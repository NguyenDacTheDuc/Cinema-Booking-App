import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { getErrorMessage } from '../api/axiosClient'
import { getPaymentResult, payBooking } from '../api/bookingApi'
import { useFetch } from '../hooks/useFetch'
import type { PaymentResult } from '../types/booking'

// Lý do thanh toán không thành công theo mã của VNPay, chỉ gồm các mã khách hay gặp
const FAILED_REASONS: Record<string, string> = {
  '09': 'Thẻ hoặc tài khoản chưa đăng ký Internet Banking.',
  '10': 'Bạn đã nhập sai thông tin thẻ quá 3 lần.',
  '11': 'Đã hết thời gian chờ thanh toán.',
  '12': 'Thẻ hoặc tài khoản đang bị khóa.',
  '13': 'Bạn đã nhập sai mã OTP.',
  '24': 'Bạn đã hủy giao dịch.',
  '51': 'Tài khoản không đủ số dư.',
  '65': 'Tài khoản đã vượt hạn mức giao dịch trong ngày.',
  '75': 'Ngân hàng đang bảo trì.',
}

function getContent(result: PaymentResult) {
  if (result.status === 'refund_required') {
    return {
      title: 'Thanh toán cần được hoàn tiền',
      text: 'VNPay đã nhận tiền nhưng đơn này không nhận thêm thanh toán được (ghế đã hết hạn giữ và thuộc về khách khác, hoặc đơn đã được trả trước đó). Số tiền sẽ được hoàn lại, vui lòng liên hệ rạp kèm mã đặt vé.',
    }
  }
  return {
    title: 'Thanh toán không thành công',
    text: `${FAILED_REASONS[result.responseCode ?? ''] ?? 'Ngân hàng hoặc VNPay đã từ chối giao dịch.'} Bạn chưa bị trừ tiền.`,
  }
}

// Trang VNPay đưa khách quay về sau khi thanh toán: /payment/result?vnp_...
function PaymentResultPage() {
  const { search } = useLocation()
  const navigate = useNavigate()
  const { data: result, error } = useFetch(() => getPaymentResult(search), [search])
  const [busy, setBusy] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)

  // Thành công thì sang thẳng vé điện tử. replace: bấm Back không quay lại trang này
  useEffect(() => {
    if (result?.status === 'success') {
      navigate(`/tickets/${result.bookingId}`, { replace: true, state: { justBooked: true } })
    }
  }, [result, navigate])

  async function handlePayAgain(bookingId: number) {
    setBusy(true)
    setPayError(null)
    try {
      window.location.assign(await payBooking(bookingId))
    } catch (err) {
      setPayError(getErrorMessage(err))
      setBusy(false)
    }
  }

  if (!error && (!result || result.status === 'success')) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center" role="status">
        <span className="mx-auto block size-12 animate-spin rounded-full border-4 border-sky/30 border-t-title" />
        <p className="mt-5 text-xl font-bold">Đang kiểm tra kết quả thanh toán...</p>
      </div>
    )
  }

  const content = result
    ? getContent(result)
    : { title: 'Không kiểm tra được kết quả thanh toán', text: `${error}. Bạn xem trạng thái đơn trong Vé của tôi.` }

  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <div className="rounded-lg border-t-4 border-red-600 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-bold">{content.title}</h1>
        <p className="mt-3 text-lg text-navy/70">{content.text}</p>
        {result && (
          <p className="mt-3 text-navy/60">
            Mã đặt vé <span className="font-mono font-semibold text-navy">{result.booking.bookingCode}</span>
          </p>
        )}
        {payError && <p className="mt-4 rounded bg-red-50 px-4 py-3 text-red-700">{payError}</p>}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {result?.status === 'failed' && result.booking.status === 'pending' && (
            <button
              type="button"
              onClick={() => handlePayAgain(result.bookingId)}
              disabled={busy}
              className="rounded bg-title px-6 py-2.5 text-lg font-semibold text-white transition hover:bg-navy disabled:opacity-60"
            >
              {busy ? 'Đang chuyển sang VNPay...' : 'Thanh toán lại'}
            </button>
          )}
          <Link
            to="/account/tickets"
            className="rounded border border-title px-6 py-2.5 text-lg font-semibold text-title transition hover:bg-title hover:text-white"
          >
            Vé của tôi
          </Link>
        </div>
      </div>
    </div>
  )
}

export default PaymentResultPage
