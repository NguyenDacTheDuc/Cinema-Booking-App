export type BookingStatus = 'pending' | 'confirmed';

// Một vé (ghế) trong đơn đặt vé
export interface BookingTicket {
  id: number;
  priceAtBooking: string | null; // giá chốt lúc đặt, Decimal nên là chuỗi
  seat: { id: number; rowLabel: string; columnNumber: number; seatType: { id: number; name: string } };
}

// Đơn đặt vé (GET /bookings/:id, GET /bookings/me)
export interface Booking {
  id: number;
  bookingCode: string;
  userId: number;
  showtimeId: number;
  createdAt: string; // dạng ISO
  totalAmount: string; // Decimal nên là chuỗi, ví dụ "190000"
  status: BookingStatus;
  showtime: {
    id: number;
    showDate: string; // "YYYY-MM-DD"
    startTime: string; // "HH:mm"
    endTime: string;
    movie: { id: number; title: string; duration: number; ageRating: string | null; posterUrl: string | null };
    room: { id: number; name: string; cinema: { id: number; name: string; address: string } };
  };
  tickets: BookingTicket[];
}

// Admin xem tất cả đơn (GET /bookings): kèm thêm người đặt
export interface AdminBooking extends Booking {
  user: { id: number; email: string };
}

export interface AdminBookingQuery {
  page: number;
  pageSize: number;
  search?: string; // mã đặt vé, email khách hoặc tên phim
  status?: BookingStatus;
}

// Một trang đơn đặt vé, total và totalRevenue tính trên mọi đơn khớp bộ lọc
export interface AdminBookingPage {
  items: AdminBooking[];
  total: number;
  totalRevenue: string; // chỉ tính đơn đã xác nhận, Decimal nên là chuỗi
}

// ======================= Chọn ghế (trang mua vé) =======================

export type SeatStatus = 'available' | 'locked' | 'booked';

// Một ghế trong sơ đồ ghế của suất chiếu (GET /showtimes/:id/seats)
export interface SeatMapItem {
  id: number;
  rowLabel: string;
  columnNumber: number;
  seatType: { id: number; name: string; price: string };
  status: SeatStatus;
  isMine: boolean; // ghế do chính tài khoản đang đăng nhập giữ
  lockedUntil: string | null; // hạn giữ ghế (chỉ có với ghế của mình), dạng ISO
}

// Kết quả giữ ghế (POST /showtimes/:id/seats/lock)
export interface SeatHold {
  showtimeId: number;
  lockedUntil: string | null;
  seats: { id: number; rowLabel: string; columnNumber: number; seatType: { id: number; name: string; price: string } }[];
  totalAmount: string;
}
