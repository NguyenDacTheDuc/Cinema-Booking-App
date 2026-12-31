import { useEffect, useState } from 'react'
import { getAdminBookings } from '../../api/bookingApi'
import Modal from '../../components/admin/Modal'
import Pagination from '../../components/common/Pagination'
import { useFetch } from '../../hooks/useFetch'
import type { AdminBooking, BookingStatus, PaymentStatus } from '../../types/booking'
import { bookingStatusStyles, getBookingBadge } from '../../utils/bookingStatus'
import { formatDate } from '../../utils/format'

// ======================= Hàm hỗ trợ =======================

// "190000.00" -> "190.000 ₫"
function formatMoney(value: number | string | null) {
  return `${Number(value ?? 0).toLocaleString('vi-VN')} ₫`
}

// "2026-10-10T05:30:00.000Z" -> "10/10/2026 12:30" (giờ Việt Nam)
function formatDateTime(value: string) {
  const date = new Date(new Date(value).getTime() + 7 * 60 * 60 * 1000)
  const hh = String(date.getUTCHours()).padStart(2, '0')
  const mi = String(date.getUTCMinutes()).padStart(2, '0')
  return `${formatDate(date.toISOString())} ${hh}:${mi}`
}

// Danh sách ghế: "A5, A6, A7"
function getSeatLabels(booking: AdminBooking) {
  return booking.tickets.map((ticket) => `${ticket.seat.rowLabel}${ticket.seat.columnNumber}`).join(', ')
}

const paymentLabels: Record<PaymentStatus, string> = {
  pending: 'Chưa có kết quả',
  success: 'Thành công',
  failed: 'Không thành công',
  refund_required: 'Cần hoàn tiền',
}

function StatusBadge({ booking }: { booking: AdminBooking }) {
  const style = getBookingBadge(booking)
  return (
    <span className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold ${style.className}`}>{style.label}</span>
  )
}

// ======================= Chi tiết đơn =======================

function BookingDetailModal({ booking, onClose }: { booking: AdminBooking; onClose: () => void }) {
  const { showtime } = booking

  return (
    <Modal title={`Đơn đặt vé ${booking.bookingCode}`} onClose={onClose} size="lg">
      <div className="flex flex-col gap-6 sm:flex-row">
        {showtime.movie.posterUrl ? (
          <img
            src={showtime.movie.posterUrl}
            alt={showtime.movie.title}
            className="h-48 w-32 shrink-0 rounded object-cover shadow"
          />
        ) : (
          <div className="flex h-48 w-32 shrink-0 items-center justify-center rounded bg-gray-200 text-sm text-navy/50">
            Chưa có poster
          </div>
        )}

        <div className="grid flex-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="text-xl font-bold">{showtime.movie.title}</p>
            <p className="text-navy/60">
              {showtime.movie.duration} phút{showtime.movie.ageRating && ` · ${showtime.movie.ageRating}`}
            </p>
          </div>
          <div>
            <p className="text-sm text-navy/60">Suất chiếu</p>
            <p className="font-semibold">
              {showtime.startTime} - {showtime.endTime}, {formatDate(showtime.showDate)}
            </p>
          </div>
          <div>
            <p className="text-sm text-navy/60">Rạp - Phòng</p>
            <p className="font-semibold">
              {showtime.room.cinema.name} - {showtime.room.name}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-sm text-navy/60">Địa chỉ rạp</p>
            <p>{showtime.room.cinema.address}</p>
          </div>
          <div>
            <p className="text-sm text-navy/60">Khách hàng</p>
            <p className="break-all font-semibold">{booking.user.email}</p>
          </div>
          <div>
            <p className="text-sm text-navy/60">Đặt lúc</p>
            <p className="font-semibold">{formatDateTime(booking.createdAt)}</p>
          </div>
          <div>
            <p className="text-sm text-navy/60">Vào rạp</p>
            <p className="font-semibold">{booking.checkedInAt ? formatDateTime(booking.checkedInAt) : 'Chưa vào'}</p>
          </div>
          <div>
            <p className="text-sm text-navy/60">Trạng thái</p>
            <div className="mt-1">
              <StatusBadge booking={booking} />
            </div>
          </div>
        </div>
      </div>

      {/* Danh sách vé: mỗi vé là 1 ghế, giá chốt lúc đặt */}
      <table className="mt-6 w-full text-left">
        <thead className="bg-navy text-white">
          <tr>
            <th className="px-4 py-2 font-semibold">Ghế</th>
            <th className="px-4 py-2 font-semibold">Loại ghế</th>
            <th className="px-4 py-2 text-right font-semibold">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          {booking.tickets.map((ticket) => (
            <tr key={ticket.id} className="border-t border-gray-200">
              <td className="px-4 py-2 font-semibold">
                {ticket.seat.rowLabel}
                {ticket.seat.columnNumber}
              </td>
              <td className="px-4 py-2">{ticket.seat.seatType.name}</td>
              <td className="px-4 py-2 text-right">{formatMoney(ticket.priceAtBooking)}</td>
            </tr>
          ))}
          {booking.foods.map((item) => (
            <tr key={`food-${item.food.id}`} className="border-t border-gray-200">
              <td colSpan={2} className="px-4 py-2">
                {item.food.name} x {item.quantity}
              </td>
              <td className="px-4 py-2 text-right">{formatMoney(Number(item.priceAtBooking) * item.quantity)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-navy">
            <td colSpan={2} className="px-4 py-3 font-semibold">
              Tổng cộng ({booking.tickets.length} vé{booking.foods.length > 0 && ' và bắp nước'})
            </td>
            <td className="px-4 py-3 text-right text-xl font-bold text-title">{formatMoney(booking.totalAmount)}</td>
          </tr>
        </tfoot>
      </table>

      {/* Các lần thanh toán qua VNPay. Đơn thanh toán mô phỏng trước đây thì không có */}
      {booking.payments.length > 0 && (
        <div className="mt-6">
          <p className="text-lg font-bold">Giao dịch VNPay</p>
          <ul className="mt-2 space-y-2">
            {booking.payments.map((payment) => (
              <li key={payment.id} className="rounded border border-gray-200 px-4 py-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className={`font-semibold ${payment.status === 'refund_required' ? 'text-red-600' : ''}`}>
                    {paymentLabels[payment.status]}
                  </span>
                  <span className="font-semibold">{formatMoney(payment.amount)}</span>
                </div>
                <p className="mt-1 break-all text-sm text-navy/60">
                  Mã giao dịch {payment.txnRef}
                  {payment.transactionNo && ` · Mã VNPay ${payment.transactionNo}`}
                  {payment.bankCode && ` · ${payment.bankCode}`}
                  {payment.responseCode && ` · Mã kết quả ${payment.responseCode}`}
                </p>
                <p className="text-sm text-navy/60">
                  {formatDateTime(payment.completedAt ?? payment.createdAt)}
                  {payment.confirmedBy && ` · Nhận kết quả qua ${payment.confirmedBy === 'ipn' ? 'IPN' : 'trình duyệt của khách'}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}

// ======================= Trang quản lý đơn đặt vé =======================

const filterClass =
  'rounded border border-gray-300 bg-white px-3 py-2 text-lg focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40'

const PAGE_SIZE = 10
const SEARCH_DELAY_MS = 400

function BookingManagementPage() {
  const [search, setSearch] = useState('') // chữ đang gõ trong ô tìm
  const [keyword, setKeyword] = useState('') // từ khóa đã gửi lên backend
  const [status, setStatus] = useState<BookingStatus | ''>('')
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState<AdminBooking | null>(null)

  // Đơn đặt vé tăng mãi theo thời gian nên backend lọc và chỉ trả về từng trang
  const { data, loading, error } = useFetch(
    () => getAdminBookings({ page, pageSize: PAGE_SIZE, ...(keyword && { search: keyword }), ...(status && { status }) }),
    [page, keyword, status],
  )
  const rows = data?.items ?? []

  // Ngừng gõ một chút mới tìm, tránh gọi API theo từng phím
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = search.trim()
      if (next === keyword) return
      setKeyword(next)
      setPage(1)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search, keyword])

  return (
    <div>
      <h1 className="text-3xl font-bold">Quản lý đơn đặt vé</h1>
      <p className="mt-2 text-lg text-navy/70">Đơn được tạo khi khách hàng đặt vé, admin chỉ xem.</p>

      {/* Bộ lọc */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm mã đặt vé, email, tên phim..."
          className={`${filterClass} w-full sm:w-80`}
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as BookingStatus | '')
            setPage(1)
          }}
          className={filterClass}
          aria-label="Trạng thái"
        >
          <option value="">Tất cả trạng thái</option>
          {Object.entries(bookingStatusStyles).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {data && (
          <p className="text-navy/70 sm:ml-auto">
            {data.total} đơn · Doanh thu <span className="font-semibold text-navy">{formatMoney(data.totalRevenue)}</span>
          </p>
        )}
      </div>

      <div className="mt-4 overflow-x-auto rounded bg-white shadow-sm">
        {/* Chỉ hiện "Đang tải" lần đầu; khi chuyển trang vẫn giữ bảng cũ cho khỏi nháy */}
        {loading && !data && <p className="p-6 text-lg text-navy/60">Đang tải...</p>}
        {!loading && error && <p className="p-6 text-lg text-red-600">{error}</p>}
        {data && rows.length === 0 && (
          <p className="p-6 text-lg text-navy/60">
            {keyword || status ? 'Không có đơn nào phù hợp.' : 'Chưa có đơn đặt vé nào.'}
          </p>
        )}

        {rows.length > 0 && (
          <table className="w-full min-w-[1000px] text-left">
            <thead className="whitespace-nowrap bg-navy text-white">
              <tr>
                <th className="px-4 py-3 font-semibold">Mã đặt vé</th>
                <th className="px-4 py-3 font-semibold">Khách hàng</th>
                <th className="px-4 py-3 font-semibold">Phim / Ghế</th>
                <th className="px-4 py-3 font-semibold">Suất chiếu</th>
                <th className="px-4 py-3 text-right font-semibold">Tổng tiền</th>
                <th className="px-4 py-3 font-semibold">Đặt lúc</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 text-center font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((booking) => (
                <tr key={booking.id} className="border-t border-gray-200 hover:bg-cream">
                  <td className="px-4 py-3 font-mono font-semibold">{booking.bookingCode}</td>
                  <td className="px-4 py-3">{booking.user.email}</td>
                  <td className="min-w-40 px-4 py-3">
                    <p>{booking.showtime.movie.title}</p>
                    <p className="text-sm text-navy/60">
                      {booking.tickets.length} vé: {getSeatLabels(booking)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="whitespace-nowrap font-semibold">
                      {booking.showtime.startTime}, {formatDate(booking.showtime.showDate)}
                    </p>
                    <p className="text-sm text-navy/60">
                      {booking.showtime.room.cinema.name} - {booking.showtime.room.name}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{formatMoney(booking.totalAmount)}</td>
                  <td className="px-4 py-3">{formatDateTime(booking.createdAt)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge booking={booking} />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      type="button"
                      onClick={() => setDetail(booking)}
                      className="whitespace-nowrap rounded border border-title px-4 py-1.5 text-title transition hover:bg-title hover:text-white"
                    >
                      Chi tiết
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Pagination page={page} pageSize={PAGE_SIZE} total={data?.total ?? 0} onChange={setPage} />

      {detail && <BookingDetailModal booking={detail} onClose={() => setDetail(null)} />}
    </div>
  )
}

export default BookingManagementPage