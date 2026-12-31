import type { Booking, BookingStatus } from '../types/booking';

// Khách hủy vé đã thanh toán chậm nhất trước giờ chiếu chừng này giờ, phải giống CANCEL_BEFORE_HOURS của backend
export const CANCEL_BEFORE_HOURS = 9;

interface StatusStyle {
  label: string;
  className: string;
}

const grayBadge = 'bg-gray-200 text-navy/70';

export const bookingStatusStyles: Record<BookingStatus, StatusStyle> = {
  pending: { label: 'Chờ thanh toán', className: 'bg-amber-100 text-amber-700' },
  confirmed: { label: 'Đã thanh toán', className: 'bg-green-100 text-green-700' },
  expired: { label: 'Hết hạn thanh toán', className: grayBadge },
  cancelled: { label: 'Đã hủy', className: grayBadge },
  refund_pending: { label: 'Chờ hoàn tiền', className: 'bg-red-100 text-red-600' },
  refunded: { label: 'Đã hoàn tiền', className: grayBadge },
};

// Đơn còn khoản phải hoàn: khách hủy vé, ghế đã thuộc về người khác, hoặc trả tiền 2 lần
export function needsRefund(booking: Pick<Booking, 'status' | 'payments'>): boolean {
  return booking.status === 'refund_pending' || booking.payments.some((payment) => payment.status === 'refund_required');
}

// Nhãn trạng thái của 1 đơn, dùng chung cho Vé của tôi, vé điện tử và trang quản lý đơn
export function getBookingBadge(booking: Pick<Booking, 'status' | 'checkedInAt' | 'payments'>): StatusStyle {
  if (booking.status !== 'confirmed' && needsRefund(booking)) {
    return bookingStatusStyles.refund_pending;
  }
  // Đơn hết hạn hoặc hủy mà VNPay đã thu tiền, nay đã hoàn xong
  if (booking.status !== 'confirmed' && booking.payments.some((payment) => payment.status === 'refunded')) {
    return bookingStatusStyles.refunded;
  }
  if (booking.checkedInAt) return { label: 'Đã vào rạp', className: grayBadge };
  return bookingStatusStyles[booking.status];
}
