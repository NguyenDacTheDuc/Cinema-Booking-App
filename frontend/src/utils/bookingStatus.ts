import type { Booking, BookingStatus } from '../types/booking';

interface StatusStyle {
  label: string;
  className: string;
}

const grayBadge = 'bg-gray-200 text-navy/70';

export const bookingStatusStyles: Record<BookingStatus, StatusStyle> = {
  pending: { label: 'Chờ thanh toán', className: 'bg-amber-100 text-amber-700' },
  confirmed: { label: 'Đã thanh toán', className: 'bg-green-100 text-green-700' },
  expired: { label: 'Hết hạn', className: grayBadge },
  cancelled: { label: 'Đã hủy', className: grayBadge },
};

// VNPay đã thu tiền nhưng không giao được vé (ghế đã thuộc về người khác, hoặc trả tiền 2 lần)
export function needsRefund(booking: Pick<Booking, 'payments'>): boolean {
  return booking.payments.some((payment) => payment.status === 'refund_required');
}

// Nhãn trạng thái của 1 đơn, dùng chung cho Vé của tôi, vé điện tử và trang quản lý đơn
export function getBookingBadge(booking: Pick<Booking, 'status' | 'checkedInAt' | 'payments'>): StatusStyle {
  if (booking.status !== 'confirmed' && needsRefund(booking)) {
    return { label: 'Chờ hoàn tiền', className: 'bg-red-100 text-red-600' };
  }
  if (booking.checkedInAt) return { label: 'Đã vào rạp', className: grayBadge };
  return bookingStatusStyles[booking.status];
}
