// Chờ thanh toán, đã thanh toán, hết hạn thanh toán, khách tự hủy khi chưa thanh toán,
// khách hủy vé đã thanh toán và chờ hoàn tiền, đã hoàn tiền
export type BookingStatus = 'pending' | 'confirmed' | 'expired' | 'cancelled' | 'refund_pending' | 'refunded';

// refund_required: VNPay đã thu tiền nhưng không giao được vé hoặc khách đã hủy vé, phải hoàn lại
export type PaymentStatus = 'pending' | 'success' | 'failed' | 'refund_required' | 'refunded';

// Cách admin hoàn tiền: gọi API của VNPay, hoặc đã tự chuyển tiền cho khách
export type RefundMethod = 'vnpay' | 'manual';

// Cách thanh toán khách chọn, demo là mô phỏng
export type PaymentMethod = 'vnpay' | 'demo'

// Một lần thanh toán qua VNPay
export interface Payment {
  id: number;
  txnRef: string;
  amount: string;
  status: PaymentStatus;
  responseCode: string | null; // mã kết quả của VNPay, 00 là thành công
  transactionNo: string | null; // mã giao dịch bên VNPay
  bankCode: string | null;
  confirmedBy: 'ipn' | 'return' | null; // nhận kết quả từ máy chủ VNPay hay từ trình duyệt của khách
  createdAt: string;
  completedAt: string | null;
  refundMethod: RefundMethod | null;
  refundTransactionNo: string | null; // mã giao dịch hoàn tiền bên VNPay
  refundedAt: string | null;
}

// Kết quả thanh toán khi VNPay đưa khách quay về web (GET /payments/vnpay/return)
export interface PaymentResult {
  bookingId: number;
  status: PaymentStatus;
  responseCode: string | null;
  booking: { bookingCode: string; status: BookingStatus };
}

// Một vé (ghế) trong đơn đặt vé
export interface BookingTicket {
  id: number;
  priceAtBooking: string | null; // giá chốt lúc đặt, Decimal nên là chuỗi
  seat: { id: number; rowLabel: string; columnNumber: number; seatType: { id: number; name: string } };
}

// Món mua kèm trong đơn
export interface BookingFood {
  quantity: number;
  priceAtBooking: string; // giá 1 phần chốt lúc mua
  food: { id: number; name: string };
}

// Đơn đặt vé (GET /bookings/:id, GET /bookings/me)
export interface Booking {
  id: number;
  bookingCode: string;
  userId: number;
  showtimeId: number;
  createdAt: string; // dạng ISO
  checkedInAt: string | null; // lúc soát vé cho vào rạp, dạng ISO, null là chưa vào
  totalAmount: string; // tiền vé + bắp nước, Decimal nên là chuỗi, ví dụ "190000"
  status: BookingStatus;
  cancelledAt: string | null; // lúc khách hủy vé đã thanh toán
  refundedAt: string | null; // lúc hoàn tiền xong cho vé đã hủy
  cancelUntil: string | null; // vé đã thanh toán, chưa dùng: hạn cuối để hủy, dạng ISO
  canCancel: boolean; // bây giờ còn hủy được không, do server tính
  payMsLeft: number | null; // đơn chờ thanh toán: thời gian còn lại để trả tiền, do server tính
  payments: Payment[];
  showtime: {
    id: number;
    showDate: string; // "YYYY-MM-DD"
    startTime: string; // "HH:mm"
    endTime: string;
    movie: { id: number; title: string; duration: number; ageRating: string | null; posterUrl: string | null };
    room: { id: number; name: string; cinema: { id: number; name: string; address: string } };
  };
  tickets: BookingTicket[];
  foods: BookingFood[];
}

// Admin xem tất cả đơn (GET /bookings): kèm thêm người đặt
export interface AdminBooking extends Booking {
  user: { id: number; email: string };
}

// Kết quả tra vé khi soát vé (GET, POST /check-in/:code)
export interface CheckInResult {
  booking: Booking & { user: { fullName: string; email: string } };
  refusal: string | null; // lý do không cho vào rạp, null là vé hợp lệ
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
  lockedUntil: string | null; // hạn giữ ghế (chỉ có với ghế của mình), dạng ISO, theo đồng hồ máy khách
  holdMsLeft: number | null; // thời gian giữ còn lại do server tính
}

// Kết quả giữ ghế (POST /showtimes/:id/seats/lock)
export interface SeatHold {
  showtimeId: number;
  lockedUntil: string | null; // theo đồng hồ máy khách
  holdMsLeft: number | null;
  seats: { id: number; rowLabel: string; columnNumber: number; seatType: { id: number; name: string; price: string } }[];
  totalAmount: string;
}
