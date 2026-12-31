import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/api';
import type { AdminBooking, AdminBookingPage, AdminBookingQuery, Booking, CheckInResult, PaymentMethod, PaymentResult, RefundMethod, SeatHold, SeatMapItem } from '../types/booking';

// Đồng hồ máy khách có thể nhanh hoặc chậm hơn server, nên tính lại hạn giữ ghế theo đồng hồ máy khách
// từ thời gian còn lại mà server trả về. Nếu không, máy nhanh 1 phút sẽ chỉ thấy đếm từ 4:00.
function withLocalDeadline<T extends { lockedUntil: string | null; holdMsLeft: number | null }>(item: T): T {
  if (item.holdMsLeft === null) return item;
  return { ...item, lockedUntil: new Date(Date.now() + item.holdMsLeft).toISOString() };
}

// Admin: đơn đặt vé theo từng trang, mới nhất trước
export async function getAdminBookings(params: AdminBookingQuery): Promise<AdminBookingPage> {
  const res = await axiosClient.get<ApiResponse<AdminBookingPage>>('/bookings', { params });
  return res.data.data;
}

// Admin: tra vé vừa quét, chưa đánh dấu gì
export async function getCheckIn(code: string): Promise<CheckInResult> {
  const res = await axiosClient.get<ApiResponse<CheckInResult>>(`/check-in/${encodeURIComponent(code)}`);
  return res.data.data;
}

// Admin: xác nhận khách vào rạp, mỗi vé chỉ được 1 lần
export async function confirmCheckIn(code: string): Promise<CheckInResult> {
  const res = await axiosClient.post<ApiResponse<CheckInResult>>(`/check-in/${encodeURIComponent(code)}`);
  return res.data.data;
}

// Khách hàng: các đơn đặt vé của chính mình
export async function getMyBookings(): Promise<Booking[]> {
  const res = await axiosClient.get<ApiResponse<Booking[]>>('/bookings/me');
  return res.data.data;
}

// Khách hàng: chi tiết 1 đơn (vé điện tử). Chỉ chủ đơn hoặc admin xem được
export async function getBookingById(id: number): Promise<Booking> {
  const res = await axiosClient.get<ApiResponse<Booking>>(`/bookings/${id}`);
  return res.data.data;
}

// Khách hàng: tạo đơn từ các ghế đang giữ kèm bắp nước.
// paymentUrl: trang VNPay để khách trả tiền, null khi thanh toán mô phỏng (đơn được xác nhận ngay)
export async function createBooking(
  showtimeId: number,
  foods: { foodId: number; quantity: number }[],
  method: PaymentMethod,
): Promise<{ booking: Booking; paymentUrl: string | null }> {
  const res = await axiosClient.post<ApiResponse<{ booking: Booking; paymentUrl: string | null }>>('/bookings', { showtimeId, foods, method });
  return res.data.data;
}

// Web có thanh toán qua VNPay không, không thì chỉ có mô phỏng
export async function getPaymentConfig(): Promise<{ vnpay: boolean }> {
  const res = await axiosClient.get<ApiResponse<{ vnpay: boolean }>>('/payments/config');
  return res.data.data;
}

// Khách hàng: thanh toán lại đơn đang chờ, trả về địa chỉ trang VNPay
export async function payBooking(id: number): Promise<string> {
  const res = await axiosClient.post<ApiResponse<{ paymentUrl: string }>>(`/bookings/${id}/pay`);
  return res.data.data.paymentUrl;
}

// Khách hàng: hủy đơn chưa thanh toán, nhả ghế
export async function cancelBooking(id: number): Promise<Booking> {
  const res = await axiosClient.post<ApiResponse<Booking>>(`/bookings/${id}/cancel`);
  return res.data.data;
}

// Khách hàng: hủy vé đã thanh toán, đơn chuyển sang chờ hoàn tiền
export async function cancelPaidBooking(id: number): Promise<Booking> {
  const res = await axiosClient.post<ApiResponse<Booking>>(`/bookings/${id}/cancel-paid`);
  return res.data.data;
}

// Admin: hoàn tiền cho 1 đơn, trả về đơn sau khi hoàn
export async function refundBooking(id: number, method: RefundMethod): Promise<AdminBooking> {
  const res = await axiosClient.post<ApiResponse<AdminBooking>>(`/bookings/${id}/refund`, { method });
  return res.data.data;
}

// Gửi nguyên các tham số VNPay gắn trên địa chỉ trang để backend kiểm tra chữ ký
export async function getPaymentResult(search: string): Promise<PaymentResult> {
  const res = await axiosClient.get<ApiResponse<PaymentResult>>(`/payments/vnpay/return${search}`);
  return res.data.data;
}

// Sơ đồ ghế của 1 suất chiếu. Có đăng nhập thì backend đánh dấu thêm ghế của mình (isMine)
export async function getSeatMap(showtimeId: number): Promise<SeatMapItem[]> {
  const res = await axiosClient.get<ApiResponse<SeatMapItem[]>>(`/showtimes/${showtimeId}/seats`);
  return res.data.data.map(withLocalDeadline);
}

// Giữ ghế: gửi toàn bộ danh sách ghế đang chọn (0-8 ghế, rỗng = nhả hết)
export async function lockSeats(showtimeId: number, seatIds: number[]): Promise<SeatHold> {
  const res = await axiosClient.post<ApiResponse<SeatHold>>(`/showtimes/${showtimeId}/seats/lock`, { seatIds });
  return withLocalDeadline(res.data.data);
}
