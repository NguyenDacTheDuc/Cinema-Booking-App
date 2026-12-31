import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { CANCEL_BEFORE_HOURS } from '../../config/constants';
import { AppError } from '../../utils/appError';
import { getVnpayConfig, requestVnpayRefund } from '../../utils/vnpay';
import { sendBookingEmail } from './bookingEmail';
import { adminBookingInclude, BookedSeat, bookingInclude, findBookingDetail, formatBooking, getCancelUntil, RELEASED_TICKET } from './bookingService';
import type { RefundInput } from './bookingValidator';

// Gọi VNPay ngay trong lúc khóa đơn, nên transaction phải được chạy lâu hơn thời gian chờ VNPay
const VNPAY_TRANSACTION_TIMEOUT_MS = 25_000;

async function lockBooking(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT "id" FROM "Booking" WHERE "id" = ${id} FOR UPDATE`;
}

// Khách: hủy cả đơn đã thanh toán. Ghế được bán lại ngay, đơn chờ admin hoàn 100% tiền.
export async function cancelPaidBooking(userId: number, id: number) {
  await prisma.$transaction(async (tx) => {
    // Khóa đơn: soát vé, bấm hủy 2 lần hoặc VNPay báo kết quả đúng lúc này đều phải chờ
    await lockBooking(tx, id);
    const booking = await tx.booking.findFirst({ where: { id, userId }, include: bookingInclude });
    if (!booking) {
      throw new AppError('Không tìm thấy đơn đặt vé', 404);
    }
    if (booking.status !== 'confirmed') {
      throw new AppError('Đơn này chưa thanh toán hoặc đã được hủy, vui lòng tải lại trang', 409);
    }
    if (booking.checkedInAt) {
      throw new AppError('Vé đã được sử dụng nên không hủy được', 409);
    }
    if (new Date() > getCancelUntil(booking.showtime)) {
      throw new AppError(`Chỉ hủy được vé chậm nhất ${CANCEL_BEFORE_HOURS} giờ trước giờ chiếu`, 409);
    }

    // Ghi lại ghế trước khi nhả (đơn cũ chưa có), để sau này vẫn xem được đơn gồm những ghế nào
    const seats: BookedSeat[] = booking.tickets.map((ticket) => ({ ...ticket, priceAtBooking: String(ticket.priceAtBooking ?? 0) }));
    await tx.booking.update({ where: { id }, data: { status: 'refund_pending', cancelledAt: new Date(), seats } });
    await tx.payment.updateMany({ where: { bookingId: id, status: 'success' }, data: { status: 'refund_required' } });
    await tx.ticket.updateMany({ where: { bookingId: id }, data: RELEASED_TICKET });
  });
  void sendBookingEmail(id, 'cancelled');
  return findBookingDetail(id);
}

// Đơn đang chờ hoàn mà không còn giao dịch nào phải hoàn: đơn đã hoàn xong
async function finishRefund(tx: Prisma.TransactionClient, id: number) {
  const remaining = await tx.payment.count({ where: { bookingId: id, status: 'refund_required' } });
  if (remaining === 0) {
    await tx.booking.updateMany({ where: { id, status: 'refund_pending' }, data: { status: 'refunded', refundedAt: new Date() } });
  }
}

const nothingToRefund = () => new AppError('Đơn này không có khoản nào cần hoàn, vui lòng tải lại trang', 409);

// Admin đã tự chuyển tiền cho khách
async function refundManually(id: number) {
  await prisma.$transaction(async (tx) => {
    await lockBooking(tx, id);
    const booking = await tx.booking.findUniqueOrThrow({ where: { id }, select: { status: true } });
    const { count } = await tx.payment.updateMany({
      where: { bookingId: id, status: 'refund_required' },
      data: { status: 'refunded', refundMethod: 'manual', refundedAt: new Date() },
    });
    if (count === 0 && booking.status !== 'refund_pending') throw nothingToRefund();
    await finishRefund(tx, id);
  });
}

// Yêu cầu VNPay hoàn tiền. VNPay từ chối thì đơn giữ nguyên để admin hoàn thủ công.
async function refundThroughVnpay(id: number) {
  const config = getVnpayConfig();
  if (!config) {
    throw new AppError('Web chưa cấu hình VNPay, vui lòng hoàn tiền thủ công', 503);
  }
  const payments = await prisma.payment.findMany({ where: { bookingId: id, status: 'refund_required' }, orderBy: { id: 'asc' } });
  if (payments.length === 0) {
    throw new AppError('Đơn này không có giao dịch VNPay nào cần hoàn', 409);
  }

  // Mỗi giao dịch lưu riêng: giao dịch sau bị từ chối thì giao dịch trước vẫn được ghi là đã hoàn
  for (const payment of payments) {
    await prisma.$transaction(
      async (tx) => {
        // Bấm 2 lần cùng lúc: lần sau phải chờ, rồi thấy giao dịch đã hoàn
        await lockBooking(tx, id);
        const { status } = await tx.payment.findUniqueOrThrow({ where: { id: payment.id }, select: { status: true } });
        if (status !== 'refund_required') throw nothingToRefund();

        const refundTransactionNo = await requestVnpayRefund(config, {
          txnRef: payment.txnRef,
          transactionNo: payment.transactionNo ?? '',
          amount: payment.amount.toNumber(),
          createdAt: payment.createdAt,
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'refunded', refundMethod: 'vnpay', refundTransactionNo, refundedAt: new Date() },
        });
        await finishRefund(tx, id);
      },
      { timeout: VNPAY_TRANSACTION_TIMEOUT_MS },
    );
  }
}

// Admin: hoàn tiền cho đơn khách đã hủy, hoặc đơn VNPay đã thu tiền mà không giao được vé
export async function refundBooking(id: number, method: RefundInput['method']) {
  const exists = await prisma.booking.count({ where: { id } });
  if (exists === 0) {
    throw new AppError('Không tìm thấy đơn đặt vé', 404);
  }
  await (method === 'vnpay' ? refundThroughVnpay(id) : refundManually(id));
  void sendBookingEmail(id, 'refunded');
  return formatBooking(await prisma.booking.findUniqueOrThrow({ where: { id }, include: adminBookingInclude }));
}
