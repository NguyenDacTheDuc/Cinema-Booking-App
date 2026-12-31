import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { getErrorMessage } from '../../api/axiosClient'
import { cancelBooking, cancelPaidBooking, getMyBookings, payBooking } from '../../api/bookingApi'
import { getMyRatings, rateMovie } from '../../api/movieApi'
import NoticeModal from '../../components/common/NoticeModal'
import Pagination from '../../components/common/Pagination'
import RatingStars from '../../components/movie/RatingStars'
import { useFetch } from '../../hooks/useFetch'
import { usePagination } from '../../hooks/usePagination'
import type { Booking } from '../../types/booking'
import { CANCEL_BEFORE_HOURS, getBookingBadge, needsRefund } from '../../utils/bookingStatus'
import { formatDate, formatDateTime, formatMoney } from '../../utils/format'

type Tab = 'upcoming' | 'watched' | 'closed'

const tabs: { value: Tab; label: string }[] = [
  { value: 'upcoming', label: 'Sắp chiếu' },
  { value: 'watched', label: 'Đã xem' },
  { value: 'closed', label: 'Đã hủy' },
]

// Số vé mỗi trang của từng tab
const PAGE_SIZES: Record<Tab, number> = { upcoming: 5, watched: 10, closed: 10 }

const EMPTY_MESSAGES: Record<Tab, string> = {
  upcoming: 'Bạn chưa có vé nào sắp chiếu.',
  watched: 'Bạn chưa xem phim nào.',
  closed: 'Bạn không có đơn nào bị hủy.',
}

// Thời điểm suất chiếu kết thúc (giờ Việt Nam), dùng để chia "Sắp chiếu" / "Đã xem"
function getEndTime(booking: Booking) {
  const { showDate, endTime } = booking.showtime
  return new Date(`${showDate}T${endTime}:00+07:00`).getTime()
}

function getStartTime(booking: Booking) {
  const { showDate, startTime } = booking.showtime
  return new Date(`${showDate}T${startTime}:00+07:00`).getTime()
}

// Đơn chờ thanh toán: thời gian còn lại và 2 nút thanh toán tiếp, hủy đơn
function PendingActions({ booking, onChanged, onError }: { booking: Booking; onChanged: () => void; onError: (message: string) => void }) {
  // Đếm từ số mili giây server trả về, không phụ thuộc đồng hồ máy khách
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil((booking.payMsLeft ?? 0) / 1000))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const deadline = Date.now() + (booking.payMsLeft ?? 0)
    const timer = window.setInterval(() => setSecondsLeft(Math.max(Math.ceil((deadline - Date.now()) / 1000), 0)), 1000)
    return () => window.clearInterval(timer)
  }, [booking.payMsLeft])

  async function handlePay() {
    setBusy(true)
    try {
      window.location.assign(await payBooking(booking.id))
    } catch (err) {
      setBusy(false)
      onError(getErrorMessage(err))
      onChanged()
    }
  }

  async function handleCancel() {
    if (!window.confirm('Hủy đơn này và nhả các ghế đã chọn?')) return
    setBusy(true)
    try {
      await cancelBooking(booking.id)
    } catch (err) {
      onError(getErrorMessage(err))
    }
    setBusy(false)
    onChanged()
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <p className="text-sm text-navy/70">
        {secondsLeft > 0 ? (
          <>
            Còn{' '}
            <span className="font-mono text-base font-bold tabular-nums text-red-600">
              {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')}
            </span>{' '}
            để thanh toán
          </>
        ) : (
          'Đã hết thời gian thanh toán, đang chờ kết quả cuối từ VNPay'
        )}
      </p>
      <button
        type="button"
        onClick={handlePay}
        disabled={busy || secondsLeft === 0}
        className="whitespace-nowrap rounded bg-title px-4 py-1.5 font-semibold text-white transition hover:bg-navy disabled:opacity-50"
      >
        Thanh toán tiếp
      </button>
      <button
        type="button"
        onClick={handleCancel}
        disabled={busy}
        className="whitespace-nowrap rounded border border-gray-300 px-4 py-1.5 font-semibold transition hover:bg-gray-100 disabled:opacity-50"
      >
        Hủy đơn
      </button>
    </div>
  )
}

// Vé đã thanh toán, chưa chiếu: nút hủy vé, hoặc lời nhắn đã quá hạn hủy
function CancelTicket({ booking, onCancelled, onChanged, onError }: { booking: Booking; onCancelled: () => void; onChanged: () => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false)
  if (!booking.cancelUntil) return null

  async function handleCancel() {
    const count = booking.tickets.length
    const question = `Hủy đơn ${booking.bookingCode}? ${count > 1 ? `Tất cả ${count} ghế trong đơn sẽ bị hủy cùng lúc. ` : ''}Bạn được hoàn 100% (${formatMoney(booking.totalAmount)}) và không khôi phục lại vé được.`
    if (!window.confirm(question)) return
    setBusy(true)
    try {
      await cancelPaidBooking(booking.id)
      onCancelled()
    } catch (err) {
      onError(getErrorMessage(err))
    }
    setBusy(false)
    onChanged()
  }

  if (!booking.canCancel) {
    return <p className="mt-3 text-sm text-navy/60">Đã quá hạn hủy vé ({CANCEL_BEFORE_HOURS} giờ trước giờ chiếu).</p>
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={handleCancel}
        disabled={busy}
        className="whitespace-nowrap rounded border border-red-500 px-4 py-1.5 font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
      >
        {busy ? 'Đang hủy...' : 'Hủy vé'}
      </button>
      <p className="text-sm text-navy/60">Hủy được đến {formatDateTime(booking.cancelUntil)}, hoàn 100%</p>
    </div>
  )
}

// Lời nhắn về việc hoàn tiền của đơn, null là không có gì để nhắn
function getRefundMessage(booking: Booking): string | null {
  const support = ' Vui lòng liên hệ rạp kèm mã đặt vé nếu cần hỗ trợ.'
  if (booking.status === 'refund_pending') {
    return `Bạn đã hủy vé này${booking.cancelledAt ? ` lúc ${formatDateTime(booking.cancelledAt)}` : ''}. Rạp sẽ hoàn lại 100% số tiền.${support}`
  }
  if (needsRefund(booking)) {
    return booking.status === 'confirmed'
      ? `Đơn này đã được thanh toán nhiều hơn 1 lần. Khoản thừa sẽ được hoàn lại.${support}`
      : `VNPay đã nhận tiền nhưng đơn không còn giữ được ghế. Số tiền sẽ được hoàn lại.${support}`
  }
  return null
}

// Lúc hoàn tiền xong, null là chưa hoàn khoản nào
function getRefundedAt(booking: Booking): string | null {
  return booking.refundedAt ?? booking.payments.findLast((payment) => payment.status === 'refunded')?.refundedAt ?? null
}

interface TicketCardProps {
  booking: Booking
  watched: boolean
  stars: number // số sao mình đã chấm cho phim này, 0 là chưa chấm
  rating: boolean // đang gửi đánh giá
  onRate: (movieId: number, stars: number) => void
  onCancelled: () => void // vừa hủy vé đã thanh toán xong
  onChanged: () => void // đơn vừa đổi trạng thái, tải lại danh sách
  onError: (message: string) => void
}

function TicketCard({ booking, watched, stars, rating, onRate, onCancelled, onChanged, onError }: TicketCardProps) {
  const { showtime } = booking
  const status = getBookingBadge(booking)
  const refundMessage = getRefundMessage(booking)
  const refundedAt = getRefundedAt(booking)
  const seats = booking.tickets.map((ticket) => `${ticket.seat.rowLabel}${ticket.seat.columnNumber}`).join(', ')

  return (
    <article className="flex gap-4 rounded-lg bg-white p-4 shadow-sm sm:gap-6 sm:p-5">
      {showtime.movie.posterUrl ? (
        <img
          src={showtime.movie.posterUrl}
          alt={showtime.movie.title}
          className="h-36 w-24 shrink-0 rounded object-cover shadow sm:h-44 sm:w-30"
        />
      ) : (
        <div className="flex h-36 w-24 shrink-0 items-center justify-center rounded bg-gray-200 text-center text-xs text-navy/50 sm:h-44 sm:w-30">
          Chưa có poster
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-title">
              {showtime.movie.title}
              {showtime.movie.ageRating && (
                <span className="ml-2 rounded bg-amber-400 px-1.5 py-0.5 align-middle text-xs font-bold text-white">
                  {showtime.movie.ageRating}
                </span>
              )}
            </h2>
            <p className="text-sm text-navy/60">
              Mã đặt vé <span className="font-mono font-semibold text-navy">{booking.bookingCode}</span>
            </p>
          </div>
          <span className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold ${status.className}`}>
            {status.label}
          </span>
        </div>

        <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-navy/60">Suất chiếu</dt>
            <dd className="font-semibold">
              {showtime.startTime} - {showtime.endTime}, {formatDate(showtime.showDate)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-navy/60">Rạp</dt>
            <dd className="font-semibold">
              {showtime.room.cinema.name} - {showtime.room.name}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-navy/60">Ghế ({booking.tickets.length} vé)</dt>
            <dd className="font-semibold">{seats}</dd>
          </div>
          <div>
            <dt className="text-sm text-navy/60">Tổng tiền</dt>
            <dd className="font-semibold">{formatMoney(booking.totalAmount)}</dd>
          </div>
          {booking.foods.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="text-sm text-navy/60">Bắp nước</dt>
              <dd className="font-semibold">{booking.foods.map((item) => `${item.food.name} x ${item.quantity}`).join(', ')}</dd>
            </div>
          )}
        </dl>

        {/* Suất chiếu đã kết thúc mới được đánh giá, backend cũng kiểm tra lại */}
        {watched && booking.status === 'confirmed' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm text-navy/60">{stars > 0 ? 'Đánh giá của bạn' : 'Đánh giá phim'}</span>
            <RatingStars value={stars} disabled={rating} onRate={(value) => onRate(showtime.movie.id, value)} />
          </div>
        )}

        {booking.status === 'pending' && <PendingActions booking={booking} onChanged={onChanged} onError={onError} />}
        {booking.status === 'expired' && !refundMessage && !refundedAt && (
          <p className="mt-3 text-sm text-navy/60">Đơn tự hủy vì chưa được thanh toán trong 10 phút. Bạn không bị trừ tiền.</p>
        )}
        {!watched && (
          <CancelTicket booking={booking} onCancelled={onCancelled} onChanged={onChanged} onError={onError} />
        )}
        {refundMessage && <p className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{refundMessage}</p>}
        {!refundMessage && refundedAt && (
          <p className="mt-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700">
            Rạp đã hoàn tiền lúc {formatDateTime(refundedAt)}. Tùy ngân hàng, tiền có thể mất vài ngày làm việc mới về tài khoản.
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-3">
          <p className="text-sm text-navy/60">{showtime.room.cinema.address}</p>
          {booking.status === 'confirmed' && (
            <Link
              to={`/tickets/${booking.id}`}
              className="whitespace-nowrap rounded border border-title px-4 py-1.5 font-semibold text-title transition hover:bg-title hover:text-white"
            >
              Xem vé điện tử
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}

function MyTicketsPage() {
  const [reloadKey, setReloadKey] = useState(0)
  const { data: bookings, loading, error } = useFetch(() => getMyBookings(), [reloadKey])
  const { data: myRatings } = useFetch(() => getMyRatings(), [])
  // Đánh giá vừa chấm, hiện ngay mà không phải tải lại: id phim -> số sao
  const [changedStars, setChangedStars] = useState<Record<number, number>>({})
  const [ratingMovieId, setRatingMovieId] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null)
  const [tab, setTab] = useState<Tab>('upcoming')
  // Mốc thời gian lúc mở trang, dùng để chia nhóm
  const [now] = useState(() => Date.now())

  // Suất chưa kết thúc (gần nhất lên đầu), suất đã chiếu xong (mới nhất lên đầu),
  // và các đơn không thành vé (backend đã sắp đơn mới nhất lên đầu)
  const closed = (bookings ?? []).filter((booking) => booking.status !== 'pending' && booking.status !== 'confirmed')
  const active = (bookings ?? []).filter((booking) => !closed.includes(booking))
  const upcoming = active
    .filter((booking) => getEndTime(booking) > now)
    .sort((a, b) => getStartTime(a) - getStartTime(b))
  const watched = active
    .filter((booking) => getEndTime(booking) <= now)
    .sort((a, b) => getStartTime(b) - getStartTime(a))
  const groups: Record<Tab, Booking[]> = { upcoming, watched, closed }
  const rows = groups[tab]
  const { pageRows, pagination } = usePagination(rows, PAGE_SIZES[tab], tab)

  // Ô vé khá cao nên chuyển trang thì cuộn về đầu danh sách
  function handlePageChange(page: number) {
    pagination.onChange(page)
    window.scrollTo({ top: 0 })
  }

  function getStars(movieId: number) {
    return changedStars[movieId] ?? myRatings?.find((item) => item.movieId === movieId)?.stars ?? 0
  }

  async function handleRate(movieId: number, stars: number) {
    setRatingMovieId(movieId)
    try {
      const saved = await rateMovie(movieId, stars)
      setChangedStars((prev) => ({ ...prev, [saved.movieId]: saved.stars }))
    } catch (err) {
      setNotice({ title: 'Không đánh giá được', message: getErrorMessage(err) })
    } finally {
      setRatingMovieId(null)
    }
  }

  return (
    <div>
      <h1 className="text-3xl font-bold">Vé của tôi</h1>

      <div className="mt-6 flex gap-2 border-b border-gray-300">
        {tabs.map((item) => {
          const isActive = item.value === tab
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setTab(item.value)}
              className={`-mb-px border-b-4 px-5 py-2.5 text-lg transition ${
                isActive ? 'border-sky font-semibold text-title' : 'border-transparent text-navy/60 hover:text-navy'
              }`}
            >
              {item.label}
              {bookings && <span className="ml-2 text-sm">({groups[item.value].length})</span>}
            </button>
          )
        })}
      </div>

      <div className="mt-6 space-y-4">
        {loading && !bookings && <p className="text-lg text-navy/60">Đang tải...</p>}
        {!loading && error && <p className="text-lg text-red-600">{error}</p>}

        {bookings && rows.length === 0 && (
          <div className="rounded-lg bg-white p-10 text-center shadow-sm">
            <p className="text-lg text-navy/60">
              {EMPTY_MESSAGES[tab]}
            </p>
            {tab === 'upcoming' && (
              <Link
                to="/"
                className="mt-4 inline-block rounded bg-title px-6 py-2.5 text-lg font-semibold text-white transition hover:bg-navy"
              >
                Đặt vé ngay
              </Link>
            )}
          </div>
        )}

        {pageRows.map((booking) => (
          <TicketCard
            key={booking.id}
            booking={booking}
            watched={tab === 'watched'}
            stars={getStars(booking.showtime.movie.id)}
            rating={ratingMovieId === booking.showtime.movie.id}
            onRate={handleRate}
            onCancelled={() =>
              setNotice({
                title: 'Đã hủy vé',
                message: 'Rạp sẽ hoàn lại 100% số tiền. Theo dõi trong tab Đã hủy.',
              })
            }
            onChanged={() => setReloadKey((value) => value + 1)}
            onError={(message) => setNotice({ title: 'Không thực hiện được', message })}
          />
        ))}
      </div>

      <Pagination {...pagination} onChange={handlePageChange} />

      {notice && <NoticeModal title={notice.title} message={notice.message} onClose={() => setNotice(null)} />}
    </div>
  )
}

export default MyTicketsPage