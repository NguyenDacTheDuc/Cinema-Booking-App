import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { startTestDatabase } from './testDatabase';

// Đóng vai VNPay: ký kết quả bằng chuỗi bí mật giả rồi gửi vào hàm xử lý IPN
const SECRET = 'CHUOI-BI-MAT-CHI-DUNG-DE-TEST';
const PRICE = 50000;

let prisma: PrismaClient;
let booking: typeof import('../src/modules/booking/bookingService');
let payment: typeof import('../src/modules/payment/paymentService');
let vnpay: typeof import('../src/utils/vnpay');
let stopDatabase: (() => Promise<void>) | undefined;

let movieId: number;
let roomId: number;
let seatIds: [number, number, number];
let userCount = 0;

before(async () => {
  stopDatabase = await startTestDatabase();
  process.env.VNPAY_TMN_CODE = 'TESTCODE';
  process.env.VNPAY_HASH_SECRET = SECRET;
  prisma = require('../src/config/prisma').default;
  booking = require('../src/modules/booking/bookingService');
  payment = require('../src/modules/payment/paymentService');
  vnpay = require('../src/utils/vnpay');

  const cinema = await prisma.cinema.create({ data: { name: 'Rạp test', address: 'Địa chỉ test' } });
  const room = await prisma.room.create({ data: { cinemaId: cinema.id, name: 'Phòng 1' } });
  const seatType = await prisma.seatType.create({ data: { name: 'standard', price: PRICE } });
  const seats = await Promise.all(
    [1, 2, 3].map((columnNumber) =>
      prisma.seat.create({ data: { roomId: room.id, seatTypeId: seatType.id, rowLabel: 'A', columnNumber } }),
    ),
  );
  movieId = (await prisma.movie.create({ data: { title: 'Phim test', duration: 120, status: 'now_showing' } })).id;
  roomId = room.id;
  // Tạo song song nên id có thể không theo thứ tự ghế, sắp lại cho khớp với getTickets
  seatIds = seats.map((seat) => seat.id).sort((a, b) => a - b) as [number, number, number];
});

after(async () => {
  await prisma?.$disconnect();
  await stopDatabase?.();
});

// ======================= Hàm hỗ trợ =======================

async function createUser(): Promise<number> {
  const user = await prisma.user.create({
    data: { email: `khach${++userCount}@example.com`, fullName: 'Khách', phone: '0900000000', dateOfBirth: new Date('2000-01-01') },
  });
  return user.id;
}

async function createShowtime(): Promise<number> {
  const showtime = await prisma.showtime.create({
    data: {
      movieId,
      roomId,
      showDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      startTime: new Date('1970-01-01T19:00:00Z'),
      endTime: new Date('1970-01-01T21:00:00Z'),
      tickets: { create: seatIds.map((seatId) => ({ seatId })) },
    },
  });
  return showtime.id;
}

const request = { get: () => undefined, ip: '127.0.0.1' };

// Bấm "Thanh toán" thêm 1 lần cho đơn đang chờ, trả về các tham số web gửi sang VNPay
async function startPayment(userId: number, bookingId: number) {
  const url = new URL(await payment.createPaymentUrl(userId, bookingId, request));
  return Object.fromEntries(url.searchParams) as Record<string, string>;
}

// Khách giữ 2 ghế, bấm thanh toán và đang ở trang VNPay
async function createPendingOrder() {
  const userId = await createUser();
  const showtimeId = await createShowtime();
  await booking.lockSeats(userId, showtimeId, { seatIds: seatIds.slice(0, 2) });
  const { id } = await booking.createBooking(userId, { showtimeId, foods: [] }, 'pending');
  return { userId, showtimeId, id, sent: await startPayment(userId, id) };
}

// Kết quả VNPay gửi về cho 1 giao dịch, đã ký
function vnpayResult(sent: Record<string, string>, changes: Record<string, string> = {}) {
  const params: Record<string, string> = {
    vnp_Amount: sent.vnp_Amount!,
    vnp_BankCode: 'NCB',
    vnp_OrderInfo: sent.vnp_OrderInfo!,
    vnp_ResponseCode: '00',
    vnp_TmnCode: 'TESTCODE',
    vnp_TransactionNo: '14000000',
    vnp_TransactionStatus: '00',
    vnp_TxnRef: sent.vnp_TxnRef!,
    ...changes,
  };
  return { ...params, vnp_SecureHash: vnpay.signVnpayParams(params, SECRET) };
}

const ipn = async (query: Record<string, string>) => (await payment.handleIpn(query)).RspCode;
const getBooking = (id: number) => prisma.booking.findUniqueOrThrow({ where: { id }, include: { tickets: true, payments: true } });
const getTickets = (showtimeId: number) => prisma.ticket.findMany({ where: { showtimeId }, orderBy: { seatId: 'asc' } });

// Thay cho việc chờ 12 phút: đẩy hạn của đơn và ghế về quá khứ
async function expireOrder(id: number) {
  const past = new Date(Date.now() - 1000);
  await prisma.booking.update({ where: { id }, data: { expiresAt: past } });
  await prisma.ticket.updateMany({ where: { bookingId: id }, data: { lockedUntil: past } });
}

// ======================= Test =======================

test('1. Bấm thanh toán: đơn ở trạng thái chờ, ghế chưa bán nhưng không ai lấy được', async () => {
  const { userId, showtimeId, id, sent } = await createPendingOrder();
  const order = await getBooking(id);
  assert.equal(order.status, 'pending');
  assert.equal(order.tickets.length, 2);
  assert.ok(order.tickets.every((ticket) => ticket.status === 'locked'));
  assert.equal(sent.vnp_Amount, String(2 * PRICE * 100));

  await assert.rejects(booking.lockSeats(await createUser(), showtimeId, { seatIds: [seatIds[0]] }), { statusCode: 409 });
  // Chính khách đó cũng phải xong đơn này mới được chọn ghế khác, và không tạo được đơn thứ 2
  await assert.rejects(booking.lockSeats(userId, showtimeId, { seatIds: [] }), { statusCode: 409 });
  await assert.rejects(booking.createBooking(userId, { showtimeId, foods: [] }, 'pending'), { statusCode: 409 });
});

test('2. VNPay báo thành công: đơn được thanh toán, ghế thành đã bán', async () => {
  const { id, sent } = await createPendingOrder();
  assert.equal(await ipn(vnpayResult(sent)), '00');
  const order = await getBooking(id);
  assert.equal(order.status, 'confirmed');
  assert.equal(order.payments[0]!.status, 'success');
  assert.equal(order.payments[0]!.confirmedBy, 'ipn');
  assert.ok(order.tickets.length === 2 && order.tickets.every((ticket) => ticket.status === 'booked' && Number(ticket.priceAtBooking) === PRICE));
});

test('3. Một giao dịch không được xác nhận 2 lần (gửi lại, và 10 lần cùng lúc)', async () => {
  const { id, sent } = await createPendingOrder();
  const result = vnpayResult(sent);
  const codes = await Promise.all(Array.from({ length: 10 }, () => ipn(result)));
  assert.equal(codes.filter((code) => code === '00').length, 1);
  assert.equal(codes.filter((code) => code === '02').length, 9);
  assert.equal(await ipn(result), '02');
  // Trình duyệt quay về sau IPN: chỉ đọc lại kết quả
  const back = await payment.handleReturn(result);
  assert.equal(back.status, 'success');
  assert.equal((await getBooking(id)).payments[0]!.confirmedBy, 'ipn');
});

test('4. Kết quả giả mạo hoặc bị sửa đều bị từ chối, đơn không đổi', async () => {
  const { id, sent } = await createPendingOrder();
  const result = vnpayResult(sent);
  const { vnp_SecureHash: _hash, ...unsigned } = result;
  assert.equal(await ipn({ ...result, vnp_Amount: '100' }), '97'); // sửa số tiền
  assert.equal(await ipn({ ...result, vnp_SecureHash: 'a'.repeat(128) }), '97'); // chữ ký giả
  assert.equal(await ipn(unsigned), '97'); // không có chữ ký
  assert.equal(await ipn(vnpayResult(sent, { vnp_Amount: '100' })), '04'); // ký đúng nhưng sai số tiền
  assert.equal(await ipn(vnpayResult(sent, { vnp_TxnRef: 'KHONGCO' })), '01');
  await assert.rejects(payment.handleReturn({ ...result, vnp_ResponseCode: '24' }), { statusCode: 400 });
  assert.equal((await getBooking(id)).status, 'pending');
});

test('5. Khách hủy trên trang VNPay: đơn vẫn chờ, thanh toán lại được', async () => {
  const { userId, id, sent } = await createPendingOrder();
  const before = await getBooking(id);
  assert.equal(await ipn(vnpayResult(sent, { vnp_ResponseCode: '24', vnp_TransactionStatus: '02' })), '00');
  let order = await getBooking(id);
  assert.equal(order.status, 'pending');
  assert.equal(order.payments[0]!.status, 'failed');

  const again = await startPayment(userId, id);
  assert.notEqual(again.vnp_TxnRef, sent.vnp_TxnRef);
  assert.equal(again.vnp_ExpireDate, sent.vnp_ExpireDate); // không kéo dài thời gian giữ ghế
  assert.equal((await getBooking(id)).expiresAt!.getTime(), before.expiresAt!.getTime());
  assert.equal(await ipn(vnpayResult(again)), '00');
  order = await getBooking(id);
  assert.equal(order.status, 'confirmed');
});

test('6. Trả tiền xong đúng lúc hết giờ, ghế chưa ai lấy: vẫn được vé', async () => {
  const { userId, id, sent } = await createPendingOrder();
  await expireOrder(id);
  assert.equal((await booking.getMyBookings(userId))[0]!.status, 'expired');
  assert.equal(await ipn(vnpayResult(sent)), '00');
  const order = await getBooking(id);
  assert.equal(order.status, 'confirmed');
  assert.equal(order.tickets.length, 2);
});

test('7. Trả tiền xong nhưng 1 ghế đã thuộc về người khác: không bán trùng, báo cần hoàn tiền', async () => {
  const { userId, showtimeId, id, sent } = await createPendingOrder();
  await expireOrder(id);
  const other = await createUser();
  await booking.lockSeats(other, showtimeId, { seatIds: [seatIds[1]] });

  assert.equal(await ipn(vnpayResult(sent)), '00');
  const [mine] = await booking.getMyBookings(userId);
  assert.equal(mine!.status, 'expired');
  assert.equal(mine!.payments[0]!.status, 'refund_required');
  assert.equal(mine!.tickets.length, 2); // vẫn xem lại được ghế đã chọn
  const tickets = await getTickets(showtimeId);
  assert.ok(tickets.every((ticket) => ticket.status !== 'booked'));
  assert.equal(tickets[1]!.lockedByUserId, other);
});

test('8. Kết quả VNPay về cùng lúc người khác giành ghế vừa hết hạn (15 lượt): ghế chỉ thuộc 1 người', async () => {
  for (let round = 0; round < 15; round++) {
    const { showtimeId, id, sent } = await createPendingOrder();
    await expireOrder(id);
    const other = await createUser();
    const [code, lock] = await Promise.allSettled([
      ipn(vnpayResult(sent)),
      booking.lockSeats(other, showtimeId, { seatIds: [seatIds[1], seatIds[0]] }),
    ]);
    assert.equal(code.status === 'fulfilled' && code.value, '00');
    const order = await getBooking(id);
    const owned = (await getTickets(showtimeId)).slice(0, 2);
    if (lock.status === 'fulfilled') {
      assert.equal(order.payments[0]!.status, 'refund_required');
      assert.ok(owned.every((ticket) => ticket.status === 'locked' && ticket.lockedByUserId === other));
    } else {
      assert.equal(lock.reason.statusCode, 409);
      assert.equal(order.status, 'confirmed');
      assert.ok(owned.every((ticket) => ticket.status === 'booked' && ticket.bookingId === id));
    }
  }
});

test('9. Trả tiền 2 lần cho cùng 1 đơn: 1 lần được vé, 1 lần phải hoàn tiền', async () => {
  const { userId, id, sent } = await createPendingOrder();
  const second = await startPayment(userId, id);
  assert.deepEqual(await Promise.all([ipn(vnpayResult(sent)), ipn(vnpayResult(second))]), ['00', '00']);
  const order = await getBooking(id);
  assert.equal(order.status, 'confirmed');
  assert.deepEqual(order.payments.map((item) => item.status).sort(), ['refund_required', 'success']);
});

test('10. Hủy đơn chờ thanh toán: nhả ghế ngay; đơn đã thanh toán hoặc của người khác thì không hủy được', async () => {
  const { userId, showtimeId, id } = await createPendingOrder();
  const other = await createUser();
  await assert.rejects(booking.cancelBooking(other, id), { statusCode: 409 });
  await assert.rejects(payment.createPaymentUrl(other, id, request), { statusCode: 404 });
  assert.equal((await booking.cancelBooking(userId, id)).status, 'cancelled');
  await booking.lockSeats(other, showtimeId, { seatIds: seatIds.slice(0, 2) });
  await assert.rejects(payment.createPaymentUrl(userId, id, request), { statusCode: 409 });

  const paid = await createPendingOrder();
  await ipn(vnpayResult(paid.sent));
  await assert.rejects(booking.cancelBooking(paid.userId, paid.id), { statusCode: 409 });
  assert.equal((await getBooking(paid.id)).status, 'confirmed');
});

test('11. IPN không tới (server đang ngủ): khách quay về web vẫn được ghi nhận', async () => {
  const { id, sent } = await createPendingOrder();
  const back = await payment.handleReturn(vnpayResult(sent));
  assert.equal(back.status, 'success');
  assert.equal((await getBooking(id)).payments[0]!.confirmedBy, 'return');
  assert.equal(await ipn(vnpayResult(sent)), '02'); // IPN tới trễ: không xử lý lại
});

test('12. Chữ ký khớp cách tính của code mẫu VNPay (sắp xếp tên, mã hóa URL, HMAC-SHA512)', () => {
  const { createHmac } = require('node:crypto');
  const params = { vnp_TxnRef: 'A1', vnp_OrderInfo: 'Thanh toan ve', vnp_ReturnUrl: 'http://localhost:5173/payment/result' };
  const text = 'vnp_OrderInfo=Thanh+toan+ve&vnp_ReturnUrl=http%3A%2F%2Flocalhost%3A5173%2Fpayment%2Fresult&vnp_TxnRef=A1';
  assert.equal(vnpay.signVnpayParams(params, SECRET), createHmac('sha512', SECRET).update(text).digest('hex'));
});

test('13. Có VNPay, khách chọn được 1 trong 2 cách: mô phỏng có vé ngay, VNPay phải chờ trả tiền', async () => {
  const { createBooking } = require('../src/modules/booking/bookingController');
  const { createBookingSchema } = require('../src/modules/booking/bookingValidator');
  const order = async (method?: string) => {
    const userId = await createUser();
    const showtimeId = await createShowtime();
    await booking.lockSeats(userId, showtimeId, { seatIds: seatIds.slice(0, 2) });
    let body: any;
    const res = { status: () => res, json: (value: unknown) => { body = value; return res; } };
    await createBooking({ ...request, user: { userId }, body: createBookingSchema.parse({ showtimeId, method }) }, res);
    return { paymentUrl: body.data.paymentUrl, saved: await getBooking(body.data.booking.id) };
  };

  const demo = await order('demo');
  assert.equal(demo.paymentUrl, null);
  assert.equal(demo.saved.status, 'confirmed');
  assert.equal(demo.saved.payments.length, 0);
  assert.ok(demo.saved.tickets.length === 2 && demo.saved.tickets.every((ticket) => ticket.status === 'booked'));

  for (const method of ['vnpay', undefined]) {
    const online = await order(method);
    assert.match(online.paymentUrl, /vnp_SecureHash=/);
    assert.equal(online.saved.status, 'pending');
  }
  assert.equal(createBookingSchema.safeParse({ showtimeId: 1, method: 'free' }).success, false);
});
