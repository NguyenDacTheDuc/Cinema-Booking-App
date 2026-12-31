import { Request, Response } from 'express';
import * as bookingService from './bookingService';
import * as checkInService from './checkInService';
import * as refundService from './refundService';
import { sendBookingEmail } from './bookingEmail';
import * as paymentService from '../payment/paymentService';
import { sendSuccess } from '../../utils/apiResponse';
import { parseId } from '../../utils/parseId';
import { AppError } from '../../utils/appError';
import { bookingCodeSchema, bookingListQuerySchema } from './bookingValidator';

// Mã trên đường dẫn không đi qua middleware validate
function parseBookingCode(value: unknown): string {
  const code = bookingCodeSchema.safeParse(value);
  if (!code.success) {
    throw new AppError('Mã đặt vé không hợp lệ', 400);
  }
  return code.data;
}

export async function getSeatMap(req: Request, res: Response) {
  const showtimeId = parseId(req.params.showtimeId);
  const seats = await bookingService.getSeatMap(showtimeId, req.user?.userId ?? null);
  sendSuccess(res, seats);
}

export async function lockSeats(req: Request, res: Response) {
  const userId = req.user!.userId;
  const showtimeId = parseId(req.params.showtimeId);
  const lock = await bookingService.lockSeats(userId, showtimeId, req.body);
  sendSuccess(res, lock);
}

export async function createBooking(req: Request, res: Response) {
  const userId = req.user!.userId;
  // Khách chọn mô phỏng, hoặc web chưa cấu hình VNPay: đơn được xác nhận ngay
  const online = paymentService.isVnpayEnabled() && req.body.method !== 'demo';
  const booking = await bookingService.createBooking(userId, req.body, online ? 'pending' : 'confirmed');
  const paymentUrl = online ? await paymentService.createPaymentUrl(userId, booking.id, req) : null;
  // Trả qua VNPay thì gửi vé khi VNPay báo thành công. Không chờ gửi xong để khách thấy vé ngay
  if (!online) void sendBookingEmail(booking.id, 'ticket');
  sendSuccess(res, { booking, paymentUrl }, 201);
}

export async function cancelBooking(req: Request, res: Response) {
  const booking = await bookingService.cancelBooking(req.user!.userId, parseId(req.params.id));
  sendSuccess(res, booking);
}

export async function cancelPaidBooking(req: Request, res: Response) {
  const booking = await refundService.cancelPaidBooking(req.user!.userId, parseId(req.params.id));
  sendSuccess(res, booking);
}

export async function refundBooking(req: Request, res: Response) {
  const booking = await refundService.refundBooking(parseId(req.params.id), req.body.method);
  sendSuccess(res, booking);
}

export async function getMyBookings(req: Request, res: Response) {
  const userId = req.user!.userId;
  const booking = await bookingService.getMyBookings(userId);
  sendSuccess(res, booking);
}

export async function getBookingById(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const booking = await bookingService.getBookingById(id, req.user!);
  sendSuccess(res, booking);
}

// Query không đi qua middleware validate (req.query trong Express 5 là chỉ đọc)
export async function getAllBookings(req: Request, res: Response) {
  const query = bookingListQuerySchema.safeParse(req.query);
  if (!query.success) {
    throw new AppError(query.error.issues.map((i) => i.message).join(', '), 400);
  }
  const bookings = await bookingService.getAllBookings(query.data);
  sendSuccess(res, bookings);
}

export async function getCheckIn(req: Request, res: Response) {
  const result = await checkInService.getCheckIn(parseBookingCode(req.params.code));
  sendSuccess(res, result);
}

export async function confirmCheckIn(req: Request, res: Response) {
  const result = await checkInService.confirmCheckIn(parseBookingCode(req.params.code));
  sendSuccess(res, result);
}
