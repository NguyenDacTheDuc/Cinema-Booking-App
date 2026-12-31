import { randomInt } from 'crypto';
import { Request } from 'express';
import { Prisma, type PaymentStatus } from '@prisma/client';
import prisma from '../../config/prisma';
import { getCorsOrigins, PAYMENT_GRACE_MINUTES } from '../../config/constants';
import { AppError } from '../../utils/appError';
import { buildVnpayUrl, getVnpayConfig, verifyVnpayParams } from '../../utils/vnpay';
import { sendBookingEmail } from '../booking/bookingEmail';
import type { BookedSeat } from '../booking/bookingService';

const SUCCESS_CODE = '00';
const SUSPECTED_CODE = '07'; // VNPay đã trừ tiền nhưng nghi ngờ gian lận
const MAX_ATTEMPTS = 3;

// Mã trả lời IPN theo quy định của VNPay. 00 và 02: xong. Các mã khác: VNPay sẽ gọi lại sau 5 phút, tối đa 10 lần
const IPN_REPLIES = {
  '00': 'Confirm Success',
  '01': 'Order not found',
  '02': 'Order already confirmed',
  '04': 'Invalid amount',
  '97': 'Invalid signature',
  '99': 'Unknown error',
} as const;
type IpnCode = keyof typeof IPN_REPLIES;

// Chưa cấu hình VNPay thì web dùng thanh toán mô phỏng
export function isVnpayEnabled(): boolean {
  return getVnpayConfig() !== null;
}

// Khách: tạo 1 lần thanh toán cho đơn đang chờ, trả về địa chỉ trang VNPay.
// Gọi lại được nhiều lần (lần trước thất bại) nhưng không kéo dài hạn thanh toán của đơn.
export async function createPaymentUrl(userId: number, bookingId: number, req: Pick<Request, 'get' | 'ip'>): Promise<string> {
  const config = getVnpayConfig();
  if (!config) {
    throw new AppError('Thanh toán trực tuyến đang tạm ngừng', 503);
  }

  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId },
    select: { bookingCode: true, status: true, totalAmount: true, expiresAt: true },
  });
  if (!booking) {
    throw new AppError('Không tìm thấy đơn đặt vé', 404);
  }
  const payUntil = new Date((booking.expiresAt?.getTime() ?? 0) - PAYMENT_GRACE_MINUTES * 60 * 1000);
  if (booking.status !== 'pending' || payUntil <= new Date()) {
    throw new AppError('Đơn này đã thanh toán, đã hủy hoặc đã hết hạn thanh toán', 409);
  }

  // Mã giao dịch chỉ gồm chữ và số, mỗi lần thanh toán 1 mã khác nhau
  const txnRef = `${booking.bookingCode}T${Date.now()}${randomInt(100, 1000)}`;
  const createdAt = new Date(); // hoàn tiền phải gửi lại đúng giờ này cho VNPay
  await prisma.payment.create({ data: { bookingId, txnRef, amount: booking.totalAmount, createdAt } });

  // Thanh toán xong thì về đúng trang web khách đang dùng (máy mình hoặc web thật)
  const origins = getCorsOrigins();
  const origin = req.get('origin');
  return buildVnpayUrl(config, {
    txnRef,
    amount: booking.totalAmount.toNumber(),
    orderInfo: `Thanh toan ve xem phim ${booking.bookingCode}`,
    returnUrl: `${origin && origins.includes(origin) ? origin : origins[0]}/payment/result`,
    ipAddress: req.ip && req.ip.includes('.') ? req.ip.replace('::ffff:', '') : '127.0.0.1',
    createdAt,
    expiresAt: payUntil,
  });
}

// Đặt vé cho đơn vừa được trả tiền. Trả về false nếu có ghế đã thuộc về người khác.
// Trường hợp khó: khách trả tiền xong đúng lúc hết hạn giữ ghế. Ghế chưa ai lấy thì vẫn giao vé.
async function takeSeats(
  tx: Prisma.TransactionClient,
  booking: { id: number; userId: number; showtimeId: number; seats: Prisma.JsonValue },
): Promise<boolean> {
  const seats = booking.seats as BookedSeat[] | null;
  if (!seats || seats.length === 0) return false;
  const seatIds = seats.map((item) => item.seat.id);

  // Khóa các vé rồi mới xem trạng thái: từ đây tới khi xong không ai giữ hay đặt được các ghế này
  await tx.$queryRaw`
    SELECT "id" FROM "Ticket"
    WHERE "showtimeId" = ${booking.showtimeId} AND "seatId" IN (${Prisma.join(seatIds)})
    ORDER BY "id" FOR UPDATE`;
  const tickets = await tx.ticket.findMany({
    where: {
      showtimeId: booking.showtimeId,
      seatId: { in: seatIds },
      OR: [
        { status: 'available' },
        { status: 'locked', bookingId: booking.id },
        { status: 'locked', lockedUntil: { lte: new Date() } },
        // Hết hạn rồi chính khách này giữ lại ghế cũ
        { status: 'locked', lockedByUserId: booking.userId, bookingId: null },
      ],
    },
    select: { id: true, seatId: true },
  });
  if (tickets.length !== seats.length) return false;

  for (const ticket of tickets) {
    await tx.ticket.update({
      where: { id: ticket.id },
      data: {
        status: 'booked',
        bookingId: booking.id,
        priceAtBooking: seats.find((item) => item.seat.id === ticket.seatId)!.priceAtBooking,
        lockedByUserId: null,
        lockedUntil: null,
      },
    });
  }
  return true;
}

// Ghi nhận kết quả của 1 giao dịch, đúng 1 lần dù được gọi bao nhiêu lần
async function applyResult(params: Record<string, string>, confirmedBy: 'ipn' | 'return'): Promise<IpnCode> {
  const payment = await prisma.payment.findUnique({ where: { txnRef: params.vnp_TxnRef ?? '' } });
  if (!payment) return '01';
  if (Number(params.vnp_Amount) !== payment.amount.toNumber() * 100) return '04';
  if (payment.status !== 'pending') return '02';

  const responseCode = params.vnp_ResponseCode ?? '';
  const paid = responseCode === SUCCESS_CODE && params.vnp_TransactionStatus === SUCCESS_CODE;

  let delivered = false;
  const code = await prisma.$transaction(async (tx): Promise<IpnCode> => {
    // Khóa đơn: 2 kết quả của cùng 1 đơn, hoặc kết quả và việc hủy đơn, phải chạy lần lượt
    await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${payment.bookingId} FOR UPDATE`;
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: payment.bookingId },
      select: { id: true, userId: true, showtimeId: true, status: true, seats: true },
    });
    const { status: currentStatus } = await tx.payment.findUniqueOrThrow({ where: { id: payment.id }, select: { status: true } });
    if (currentStatus !== 'pending') return '02';

    let status: PaymentStatus = 'failed';
    if (paid) {
      // Đơn đã được trả bằng giao dịch khác (kể cả đã hủy vé sau đó), hoặc ghế đã thuộc về người khác: phải hoàn tiền
      const unpaid = booking.status === 'pending' || booking.status === 'expired' || booking.status === 'cancelled';
      delivered = unpaid && (await takeSeats(tx, booking));
      status = delivered ? 'success' : 'refund_required';
      if (delivered) {
        await tx.booking.update({ where: { id: booking.id }, data: { status: 'confirmed', expiresAt: null } });
      }
    } else if (responseCode === SUSPECTED_CODE) {
      status = 'refund_required';
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status,
        responseCode: responseCode.slice(0, 10),
        transactionNo: params.vnp_TransactionNo?.slice(0, 30) ?? null,
        bankCode: params.vnp_BankCode?.slice(0, 20) ?? null,
        confirmedBy,
        completedAt: new Date(),
      },
    });
    return '00';
  });
  // Gửi vé sau khi đã lưu xong, không chờ để trả lời VNPay ngay
  if (delivered) void sendBookingEmail(payment.bookingId, 'ticket');
  return code;
}

// Xung đột với người khác đang giữ cùng ghế (deadlock) thì database hủy 1 bên: thử lại
async function applyResultWithRetry(params: Record<string, string>, confirmedBy: 'ipn' | 'return'): Promise<IpnCode> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await applyResult(params, confirmedBy);
    } catch (err) {
      if (attempt >= MAX_ATTEMPTS || !(err instanceof Prisma.PrismaClientKnownRequestError)) throw err;
    }
  }
}

// VNPay gọi thẳng từ server của họ (IPN) để báo kết quả, không phụ thuộc trình duyệt của khách
export async function handleIpn(query: Record<string, unknown>) {
  const reply = (code: IpnCode) => ({ RspCode: code, Message: IPN_REPLIES[code] });
  const config = getVnpayConfig();
  if (!config) return reply('99');

  const params = verifyVnpayParams(query, config.hashSecret);
  if (!params) return reply('97');
  try {
    return reply(await applyResultWithRetry(params, 'ipn'));
  } catch (err) {
    console.error('Lỗi xử lý IPN của VNPay:', err);
    return reply('99');
  }
}

// Trình duyệt của khách quay về web kèm kết quả đã được VNPay ký.
// Thường thì IPN đã xử lý trước, ở đây chỉ đọc lại. Nếu IPN chưa tới (chạy ở máy, server đang ngủ)
// thì ghi nhận luôn: chữ ký và cách xử lý giống hệt IPN nên không giả mạo hay ghi 2 lần được.
export async function handleReturn(query: Record<string, unknown>) {
  const config = getVnpayConfig();
  const params = config && verifyVnpayParams(query, config.hashSecret);
  if (!params) {
    throw new AppError('Kết quả thanh toán không hợp lệ', 400);
  }

  const code = await applyResultWithRetry(params, 'return');
  if (code !== '00' && code !== '02') {
    throw new AppError('Không tìm thấy giao dịch này', 404);
  }
  return prisma.payment.findUniqueOrThrow({
    where: { txnRef: params.vnp_TxnRef! },
    select: { bookingId: true, status: true, responseCode: true, booking: { select: { bookingCode: true, status: true } } },
  });
}
