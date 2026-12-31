import { useState } from 'react'
import type { FormEvent } from 'react'
import { getErrorMessage } from '../../api/axiosClient'
import { confirmCheckIn, getCheckIn } from '../../api/bookingApi'
import QrScanner from '../../components/admin/QrScanner'
import type { CheckInResult } from '../../types/booking'
import { formatDate, formatDateTime } from '../../utils/format'

// 1 dòng thông tin trên vé
function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-navy/60">{label}</dt>
      <dd className="text-lg font-semibold">{value}</dd>
    </div>
  )
}

// Trang soát vé: /admin/check-in. Quét mã QR trên vé hoặc nhập mã, xem thông tin rồi xác nhận cho vào rạp
function CheckInPage() {
  const [scanning, setScanning] = useState(false)
  const [code, setCode] = useState('')
  const [result, setResult] = useState<CheckInResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Tra vé hoặc xác nhận vào rạp, chung cách xử lý lỗi
  async function run(request: () => Promise<CheckInResult>) {
    setBusy(true)
    setError(null)
    try {
      setResult(await request())
    } catch (err) {
      setResult(null)
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function handleScan(text: string) {
    setScanning(false)
    setCode(text.trim().slice(0, 20))
    run(() => getCheckIn(text.trim()))
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!code.trim()) return
    setScanning(false)
    run(() => getCheckIn(code.trim()))
  }

  function handleNext(openCamera: boolean) {
    setResult(null)
    setError(null)
    setCode('')
    setScanning(openCamera)
  }

  const booking = result?.booking
  const justCheckedIn = result?.refusal === null && booking?.checkedInAt

  // Dải màu trên cùng: xanh lá là được vào, đỏ là từ chối, xanh dương là chờ xác nhận
  let banner = { title: 'Vé hợp lệ', text: 'Kiểm tra thông tin rồi xác nhận cho khách vào rạp', className: 'bg-title' }
  if (justCheckedIn) {
    banner = { title: 'Đã xác nhận vào rạp', text: `Lúc ${formatDateTime(booking.checkedInAt!)}`, className: 'bg-green-700' }
  } else if (result?.refusal || error) {
    banner = { title: 'Không cho vào', text: result?.refusal ?? error ?? '', className: 'bg-red-600' }
  }

  return (
    <div>
      <h1 className="text-3xl font-bold">Soát vé</h1>
      <p className="mt-1 text-lg text-navy/60">Quét mã QR trên vé điện tử hoặc nhập mã đặt vé của khách</p>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <section className="rounded-lg bg-white p-6 shadow-sm">
          {scanning ? (
            <>
              <QrScanner onScan={handleScan} />
              <button
                type="button"
                onClick={() => setScanning(false)}
                className="mt-4 w-full rounded border border-gray-300 px-6 py-2.5 text-lg transition hover:bg-gray-100"
              >
                Tắt camera
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleNext(true)}
              disabled={busy}
              className="w-full rounded bg-title px-6 py-4 text-lg font-semibold text-white transition hover:bg-navy disabled:opacity-60"
            >
              Mở camera quét mã
            </button>
          )}

          <form onSubmit={handleSubmit} className="mt-6 border-t border-gray-200 pt-6">
            <label htmlFor="booking-code" className="font-semibold">
              Nhập mã đặt vé
            </label>
            <div className="mt-2 flex gap-3">
              <input
                id="booking-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ví dụ: CB7K2M9QXA"
                autoComplete="off"
                maxLength={20}
                className="min-w-0 flex-1 rounded border border-gray-300 px-4 py-2.5 font-mono text-lg uppercase placeholder:font-sans placeholder:normal-case focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40"
              />
              <button
                type="submit"
                disabled={busy || !code.trim()}
                className="whitespace-nowrap rounded border border-title px-6 py-2.5 text-lg font-semibold text-title transition enabled:hover:bg-title enabled:hover:text-white disabled:opacity-50"
              >
                Kiểm tra
              </button>
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-lg bg-white shadow-sm" aria-live="polite">
          {!result && !error && (
            <p className="px-6 py-16 text-center text-lg text-navy/60">
              {busy ? 'Đang kiểm tra vé...' : 'Thông tin vé sẽ hiện ở đây'}
            </p>
          )}

          {(result || error) && (
            <div className={`px-6 py-5 text-white ${banner.className}`}>
              <p className="text-2xl font-bold">{banner.title}</p>
              <p className="mt-1 text-lg">{banner.text}</p>
            </div>
          )}

          {booking && (
            <div className="p-6">
              <h2 className="text-2xl font-bold text-title">{booking.showtime.movie.title}</h2>
              {booking.showtime.movie.ageRating && (
                <p className="mt-1 text-navy/60">Phân loại {booking.showtime.movie.ageRating}, kiểm tra tuổi khách nếu cần</p>
              )}
              <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                <Info
                  label={`Ghế (${booking.tickets.length} vé)`}
                  value={booking.tickets.map((ticket) => `${ticket.seat.rowLabel}${ticket.seat.columnNumber}`).join(', ')}
                />
                <Info label="Phòng chiếu" value={booking.showtime.room.name} />
                <Info
                  label="Suất chiếu"
                  value={`${booking.showtime.startTime} - ${booking.showtime.endTime}, ${formatDate(booking.showtime.showDate)}`}
                />
                <Info label="Rạp" value={booking.showtime.room.cinema.name} />
                <Info label="Khách hàng" value={booking.user.fullName} />
                <Info label="Mã đặt vé" value={booking.bookingCode} />
                {booking.foods.length > 0 && (
                  <Info label="Bắp nước" value={booking.foods.map((item) => `${item.food.name} x ${item.quantity}`).join(', ')} />
                )}
              </dl>
            </div>
          )}

          {(result || error) && (
            <div className="flex flex-wrap gap-3 border-t border-gray-200 px-6 py-5">
              {booking && !result.refusal && !justCheckedIn && (
                <button
                  type="button"
                  onClick={() => run(() => confirmCheckIn(booking.bookingCode))}
                  disabled={busy}
                  className="rounded bg-title px-6 py-2.5 text-lg font-semibold text-white transition hover:bg-navy disabled:opacity-60"
                >
                  {busy ? 'Đang xử lý...' : 'Xác nhận vào rạp'}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleNext(true)}
                disabled={busy}
                className="rounded border border-title px-6 py-2.5 text-lg font-semibold text-title transition hover:bg-title hover:text-white disabled:opacity-60"
              >
                Quét vé tiếp theo
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export default CheckInPage
