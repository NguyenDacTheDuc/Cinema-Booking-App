import QRCode from 'qrcode';
import prisma from '../../config/prisma';
import { CANCEL_BEFORE_HOURS, getCorsOrigins } from '../../config/constants';
import { sendEmail } from '../../utils/email';
import { bookingInclude, formatBooking } from './bookingService';

type EmailKind = 'ticket' | 'cancelled' | 'refunded';

const QR_CONTENT_ID = 'ticket-qr';

// Tên phim, tên khách do người dùng nhập: đổi ký tự đặc biệt để không chèn được HTML vào thư
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatMoney(value: { toString(): string }): string {
  return `${Number(value).toLocaleString('vi-VN')} ₫`;
}

// Địa chỉ web đặt trong thư: trên web thật lấy địa chỉ https, chạy ở máy thì lấy localhost
function getWebUrl(): string {
  const origins = getCorsOrigins();
  const live = process.env.NODE_ENV === 'production' ? origins.find((origin) => origin.startsWith('https://')) : undefined;
  return live ?? origins[0]!;
}

async function findBooking(id: number) {
  const booking = await prisma.booking.findUniqueOrThrow({
    where: { id },
    include: { ...bookingInclude, user: { select: { email: true, fullName: true } } },
  });
  return formatBooking(booking);
}

function buildContent(kind: EmailKind, booking: Awaited<ReturnType<typeof findBooking>>) {
  const { showtime, bookingCode } = booking;
  const amount = formatMoney(booking.totalAmount);

  const contents = {
    ticket: {
      subject: `Vé xem phim ${bookingCode} - ${showtime.movie.title}`,
      title: 'Đặt vé thành công',
      intro: 'Cảm ơn bạn đã đặt vé. Đưa mã QR dưới đây cho nhân viên tại rạp để vào phòng chiếu.',
      note: `Vui lòng có mặt trước giờ chiếu ít nhất 15 phút. Bạn hủy được vé và nhận lại 100% tiền trong mục Vé của tôi, chậm nhất ${CANCEL_BEFORE_HOURS} giờ trước giờ chiếu.`,
      link: { label: 'Xem vé điện tử', path: `/tickets/${booking.id}` },
    },
    cancelled: {
      subject: `Đã hủy vé ${bookingCode}`,
      title: 'Vé của bạn đã được hủy',
      intro: `Rạp đã nhận yêu cầu hủy vé. Số tiền ${amount} sẽ được hoàn lại 100%. Bạn sẽ nhận thêm một email khi rạp hoàn tiền xong.`,
      note: 'Mã QR của vé này không còn dùng được. Nếu bạn không hủy vé, vui lòng đổi mật khẩu và liên hệ rạp ngay.',
      link: { label: 'Xem đơn của tôi', path: '/account/tickets' },
    },
    refunded: {
      subject: `Đã hoàn tiền đơn ${bookingCode}`,
      title: 'Rạp đã hoàn tiền cho bạn',
      intro:
        booking.status === 'confirmed'
          ? 'Khoản bạn trả thừa cho đơn dưới đây đã được hoàn lại. Vé của bạn vẫn dùng bình thường.'
          : `Số tiền ${amount} của đơn dưới đây đã được hoàn lại 100%.`,
      note: 'Tùy ngân hàng, tiền có thể mất vài ngày làm việc mới về tài khoản. Nếu chưa nhận được, vui lòng liên hệ rạp kèm mã đặt vé.',
      link: { label: 'Xem đơn của tôi', path: '/account/tickets' },
    },
  };
  return contents[kind];
}

// Gửi thư về 1 đơn đặt vé. Không bao giờ báo lỗi ra ngoài: thư không gửi được thì vé và việc hủy vé vẫn bình thường.
// Gọi sau khi đã lưu xong vào database, không cần chờ.
export async function sendBookingEmail(bookingId: number, kind: EmailKind): Promise<void> {
  try {
    const booking = await findBooking(bookingId);
    const { showtime, user, bookingCode } = booking;
    const content = buildContent(kind, booking);
    const seats = booking.tickets.map(({ seat }) => `${seat.rowLabel}${seat.columnNumber}`).join(', ');

    const rows: [string, string][] = [
      ['Mã đặt vé', bookingCode],
      ['Phim', showtime.movie.title],
      ['Suất chiếu', `${showtime.startTime} - ${showtime.endTime}, ${showtime.showDate.split('-').reverse().join('/')}`],
      ['Rạp', `${showtime.room.cinema.name} - ${showtime.room.name}`],
      ['Địa chỉ', showtime.room.cinema.address],
      [`Ghế (${booking.tickets.length} vé)`, seats],
      ...(booking.foods.length > 0
        ? [['Bắp nước', booking.foods.map((item) => `${item.food.name} x ${item.quantity}`).join(', ')] as [string, string]]
        : []),
      ['Tổng tiền', formatMoney(booking.totalAmount)],
    ];

    const html = `
<div style="background:#f4f5f0;padding:24px 12px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1c2b4a">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden">
    <div style="background:#1c2b4a;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:bold">${content.title}</div>
    <div style="padding:24px">
      <p style="margin:0 0 8px">Xin chào ${escapeHtml(user.fullName)},</p>
      <p style="margin:0 0 16px">${content.intro}</p>
      ${
        kind === 'ticket'
          ? `<div style="text-align:center;margin:0 0 16px">
        <img src="cid:${QR_CONTENT_ID}" width="200" height="200" alt="Mã QR vé ${bookingCode}" style="display:inline-block">
        <p style="margin:4px 0 0;font-family:monospace;font-size:22px;font-weight:bold;letter-spacing:3px">${bookingCode}</p>
      </div>`
          : ''
      }
      <table style="width:100%;border-collapse:collapse">
        ${rows
          .map(
            ([label, value]) =>
              `<tr><td style="padding:8px 12px 8px 0;border-top:1px solid #e5e7eb;color:#6b7280;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:8px 0;border-top:1px solid #e5e7eb;font-weight:bold;text-align:right">${escapeHtml(value)}</td></tr>`,
          )
          .join('\n        ')}
      </table>
      <p style="text-align:center;margin:24px 0">
        <a href="${getWebUrl()}${content.link.path}" style="display:inline-block;background:#3a8dc5;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:4px;font-weight:bold">${content.link.label}</a>
      </p>
      <p style="margin:0;font-size:14px;color:#6b7280">${content.note}</p>
    </div>
  </div>
</div>`;

    // Gmail không hiện ảnh nhúng thẳng trong HTML nên mã QR phải là ảnh đính kèm
    const image =
      kind === 'ticket'
        ? { contentId: QR_CONTENT_ID, filename: `${bookingCode}.png`, png: await QRCode.toBuffer(bookingCode, { width: 400, margin: 2 }) }
        : undefined;
    await sendEmail(user.email, content.subject, html, image);
  } catch (err) {
    console.error(`Không gửi được email (${kind}) của đơn ${bookingId}:`, err instanceof Error ? err.message : 'không rõ');
  }
}
