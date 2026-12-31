import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/api';
import type { AdminBookingPage, AdminBookingQuery, Booking, CheckInResult, SeatHold, SeatMapItem } from '../types/booking';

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

// Khách hàng: thanh toán các ghế đang giữ ở 1 suất chiếu kèm bắp nước, tạo đơn và trả về đơn vừa tạo
export async function createBooking(showtimeId: number, foods: { foodId: number; quantity: number }[]): Promise<Booking> {
  const res = await axiosClient.post<ApiResponse<Booking>>('/bookings', { showtimeId, foods });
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
