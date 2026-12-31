import { useEffect, useState } from 'react'
import { getErrorMessage } from '../../api/axiosClient'
import { getAdminBookings, refundBooking } from '../../api/bookingApi'
import Modal from '../../components/admin/Modal'
import Pagination from '../../components/common/Pagination'
import { useFetch } from '../../hooks/useFetch'
import type { AdminBooking, BookingStatus, PaymentStatus, RefundMethod } from '../../types/booking'
import { bookingStatusStyles, getBookingBadge, needsRefund } from '../../utils/bookingStatus'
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
  refunded: 'Đã hoàn tiền',
}

function StatusBadge({ booking }: { booking: AdminBooking }) {
  const style = getBookingBadge(booking)
  return (
    <span className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold ${style.className}`}>{style.label}</span>
  )
}

// ======================= Hoàn tiền =======================

// Khung hoàn tiền trong chi tiết đơn. Đơn không trả qua VNPay thì chỉ hoàn thủ công được
function RefundPanel({ booking, onRefunded }: { booking: AdminBooking; onRefunded: (booking: AdminBooking) => void }) {
  const [busy, setBusy] = useState<RefundMethod | null>(null)
  const [error, setError] = useState<string | null>(null)
  const owed = booking.payments.filter((payment) => payment.status === 'refund_required')
  const amount = owed.length > 0 ? owed.reduce((sum, payment) => sum + Number(payment.amount), 0) : Number(booking.totalAmount)

  async function handleRefund(method: RefundMethod) {
    const question =
      method === 'vnpay'
        ? `Yêu cầu VNPay hoàn ${formatMoney(amount)} cho khách?`
        : `Xác nhận bạn đã chuyển trả ${formatMoney(amount)} cho khách? Thao tác này không hoàn tác được.`
    if (!window.confirm(question)) return
    setBusy(method)
    setError(null)
    try {
      onRefunded(await refundBooking(booking.id, method))
    } catch (err) {
      setError(getErrorMessage(err))
    }
    setBusy(null)
  }

  return (
    <div className="mt-6 rounded border border-red-200 bg-red-50 px-4 py-4">
      <p className="font-semibold text-red-700">Cần hoàn cho khách {formatMoney(amount)}</p>
      <p className="mt-1 text-sm text-navy/70">
        {booking.cancelledAt && `Khách hủy vé lúc ${formatDateTime(booking.cancelledAt)}. `}
        {owed.length > 0
          ? 'Thử hoàn qua VNPay trước. Nếu VNPay từ chối, chuyển tiền cho khách rồi bấm Đã hoàn tiền.'
          : 'Đơn này không trả qua VNPay. Chuyển tiền cho khách rồi bấm Đã hoàn tiền.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {owed.length > 0 && (
          <button
            type="button"
            onClick={() => handleRefund('vnpay')}
            disabled={busy !== null}
            className="rounded bg-title px-4 py-2 font-semibold text-white transition hover:bg-navy disabled:opacity-50"
          >
            {busy === 'vnpay' ? 'Đang gửi VNPay...' : 'Hoàn qua VNPay'}
          </button>
        )}
        <button
          type="button"
          onClick={() => handleRefund('manual')}
          disabled={busy !== null}
          className="rounded border border-title px-4 py-2 font-semibold text-title transition hover:bg-title hover:text-white disabled:opacity-50"
        >
          {busy === 'manual' ? 'Đang lưu...' : 'Đã hoàn tiền'}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

// ======================= Chi tiết đơn =======================

interface BookingDetailModalProps {
  booking: AdminBooking
  onRefunded: (booking: AdminBooking) => void
  onClose: () => void
}

function BookingDetailModal({ booking, onRefunded, onClose }: BookingDetailModalProps) {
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

      {needsRefund(booking) && <RefundPanel booking={booking} onRefunded={onRefunded} />}
      {booking.refundedAt && (
        <p className="mt-6 rounded bg-green-50 px-4 py-3 text-green-700">
          Đã hoàn tiền cho khách lúc {formatDateTime(booking.refundedAt)}.
        </p>
      )}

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
                {payment.refundedAt && (
                  <p className="text-sm text-green-700">
                    Hoàn tiền {formatDateTime(payment.refundedAt)} ·{' '}
                    {payment.refundMethod === 'vnpay' ? 'Qua VNPay' : 'Admin chuyển thủ công'}
                    {payment.refundTransactionNo && ` · Mã hoàn tiền ${payment.refundTransactionNo}`}
                  </p>
                )}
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
  const [reloadKey, setReloadKey] = useState(0)
  const [detail, setDetail] = useState<AdminBooking | null>(null)

  // Đơn đặt vé tăng mãi theo thời gian nên backend lọc và chỉ trả về từng trang
  const { data, loading, error } = useFetch(
    () => getAdminBookings({ page, pageSize: PAGE_SIZE, ...(keyword && { search: keyword }), ...(status && { status }) }),
    [page, keyword, status, reloadKey],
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
      <p className="mt-2 text-lg text-navy/70">Đơn được tạo khi khách hàng đặt vé. Đơn chờ hoàn tiền thì mở Chi tiết để hoàn.</p>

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

      {detail && (
        <BookingDetailModal
          booking={detail}
          onRefunded={(booking) => {
            setDetail(booking)
            setReloadKey((value) => value + 1)
          }}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  )
}

export default BookingManagementPage