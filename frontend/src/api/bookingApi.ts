import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/api';
import type { AdminBookingPage, AdminBookingQuery, Booking, SeatHold, SeatMapItem } from '../types/booking';

// Admin: đơn đặt vé theo từng trang, mới nhất trước
export async function getAdminBookings(params: AdminBookingQuery): Promise<AdminBookingPage> {
  const res = await axiosClient.get<ApiResponse<AdminBookingPage>>('/bookings', { params });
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

// Khách hàng: thanh toán các ghế đang giữ ở 1 suất chiếu, tạo đơn và trả về đơn vừa tạo
export async function createBooking(showtimeId: number): Promise<Booking> {
  const res = await axiosClient.post<ApiResponse<Booking>>('/bookings', { showtimeId });
  return res.data.data;
}

// Sơ đồ ghế của 1 suất chiếu. Có đăng nhập thì backend đánh dấu thêm ghế của mình (isMine)
export async function getSeatMap(showtimeId: number): Promise<SeatMapItem[]> {
  const res = await axiosClient.get<ApiResponse<SeatMapItem[]>>(`/showtimes/${showtimeId}/seats`);
  return res.data.data;
}

// Giữ ghế: gửi toàn bộ danh sách ghế đang chọn (0-8 ghế, rỗng = nhả hết)
export async function lockSeats(showtimeId: number, seatIds: number[]): Promise<SeatHold> {
  const res = await axiosClient.post<ApiResponse<SeatHold>>(`/showtimes/${showtimeId}/seats/lock`, { seatIds });
  return res.data.data;
}
