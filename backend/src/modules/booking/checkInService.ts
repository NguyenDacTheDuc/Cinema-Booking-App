import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { CHECK_IN_EARLY_MINUTES } from '../../config/constants';
import { AppError } from '../../utils/appError';
import { formatDate, formatTime, getShowtimeEndAt, getShowtimeStartAt } from '../../utils/dateTime';
import { bookingInclude, formatBooking } from './bookingService';

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

// Người soát vé cần thêm tên khách để đối chiếu
const checkInInclude = {
  ...bookingInclude,
  user: { select: { fullName: true, email: true } },
} satisfies Prisma.BookingInclude;

type CheckInBooking = Prisma.BookingGetPayload<{ include: typeof checkInInclude }>;

// Ngày của cột DATE -> "31/12/2026"
function formatShowDate(value: Date): string {
  return formatDate(value).split('-').reverse().join('/');
}

// Lý do không cho vào rạp, null là vé hợp lệ.
// Vé dùng được từ đầu ngày chiếu (giờ Việt Nam) tới khi suất chiếu kết thúc.
function getRefusal(booking: CheckInBooking, now: Date): string | null {
  const { showtime } = booking;

  if (booking.checkedInAt) {
    const usedAt = new Date(booking.checkedInAt.getTime() + VIETNAM_OFFSET_MS);
    return `Vé đã được sử dụng lúc ${formatTime(usedAt)} ngày ${formatShowDate(usedAt)}`;
  }
  if (booking.status === 'refund_pending' || booking.status === 'refunded') {
    return 'Vé này đã được khách hủy';
  }
  if (booking.status !== 'confirmed') {
    return 'Đơn đặt vé chưa được thanh toán';
  }
  if (now >= getShowtimeEndAt(showtime)) {
    return 'Suất chiếu của vé này đã kết thúc';
  }

  const dayStart = showtime.showDate.getTime() - VIETNAM_OFFSET_MS;
  const earlyStart = getShowtimeStartAt(showtime.showDate, showtime.startTime).getTime() - CHECK_IN_EARLY_MINUTES * 60 * 1000;
  if (now.getTime() < Math.min(dayStart, earlyStart)) {
    return `Chưa tới ngày chiếu, vé dành cho suất ${formatTime(showtime.startTime)} ngày ${formatShowDate(showtime.showDate)}`;
  }
  return null;
}

async function findByCode(bookingCode: string): Promise<CheckInBooking> {
  const booking = await prisma.booking.findUnique({ where: { bookingCode }, include: checkInInclude });
  if (!booking) {
    throw new AppError('Không tìm thấy vé với mã này', 404);
  }
  return booking;
}

// Admin: xem vé vừa quét và biết có được vào rạp hay không (chưa đánh dấu gì)
export async function getCheckIn(bookingCode: string) {
  const booking = await findByCode(bookingCode);
  return { booking: formatBooking(booking), refusal: getRefusal(booking, new Date()) };
}

// Admin: xác nhận khách vào rạp, tính cho tất cả ghế trong đơn và chỉ được 1 lần
export async function confirmCheckIn(bookingCode: string) {
  const booking = await findByCode(bookingCode);
  const now = new Date();
  const refusal = getRefusal(booking, now);
  if (refusal) {
    throw new AppError(refusal, 409);
  }

  // Kèm điều kiện "chưa vào" và "chưa hủy": 2 người cùng quét 1 vé, hoặc khách hủy đúng lúc này, thì chỉ 1 bên được
  const { count } = await prisma.booking.updateMany({
    where: { id: booking.id, status: 'confirmed', checkedInAt: null },
    data: { checkedInAt: now },
  });
  if (count === 0) {
    throw new AppError('Vé vừa được sử dụng ở máy khác hoặc vừa bị hủy, vui lòng quét lại', 409);
  }
  return { booking: formatBooking({ ...booking, checkedInAt: now }), refusal: null };
}
