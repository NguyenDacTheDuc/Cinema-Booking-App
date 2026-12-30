import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { resendCode } from '../../api/authApi'
import { getErrorMessage } from '../../api/axiosClient'
import { useAuth } from '../../hooks/useAuth'
import type { PendingRegistration } from '../../types/auth'

const CODE_LENGTH = 6
const RESEND_SECONDS = 60 // khớp với CODE_RESEND_SECONDS ở backend

interface VerifyCodeFormProps {
  pending: PendingRegistration
  onCancel: () => void
}

// Hiện thay cho form Đăng ký sau khi backend đã gửi mã 6 số tới email
function VerifyCodeForm({ pending, onCancel }: VerifyCodeFormProps) {
  const { verifyRegistration } = useAuth()
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS)

  // Đếm ngược tới lúc được bấm gửi lại mã
  useEffect(() => {
    if (secondsLeft === 0) return
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (code.length !== CODE_LENGTH) {
      setError(`Mã xác nhận gồm ${CODE_LENGTH} chữ số`)
      return
    }
    setSubmitting(true)
    try {
      // Thành công thì user có giá trị, trang Đăng ký tự chuyển trang
      await verifyRegistration({ registrationId: pending.registrationId, code })
    } catch (err) {
      setError(getErrorMessage(err))
      setSubmitting(false)
    }
  }

  async function handleResend() {
    setError(null)
    setNotice(null)
    setResending(true)
    try {
      await resendCode(pending.registrationId)
      setCode('')
      setNotice('Đã gửi mã mới, mã cũ không còn dùng được.')
      setSecondsLeft(RESEND_SECONDS)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-center text-5xl">Xác nhận email</h1>
      <p className="mt-4 text-center text-lg text-navy/70">
        Chúng tôi đã gửi mã 6 số tới <strong className="break-all">{pending.email}</strong>. Mã có hiệu lực trong 10 phút. Không
        thấy thư thì bạn kiểm tra cả mục Spam.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label="Mã xác nhận"
          placeholder="000000"
          autoFocus
          value={code}
          // Dán "123 456" cũng nhận, chỉ giữ lại các chữ số
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          className="mx-auto block w-full max-w-xs rounded border border-gray-300 bg-white px-4 py-3 text-center text-3xl tracking-[0.4em] placeholder:text-gray-300 focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40"
        />

        {error && <p className="text-center text-red-600">{error}</p>}
        {notice && <p className="text-center text-green-700">{notice}</p>}

        <div className="flex justify-center gap-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-gray-300 px-5 py-2.5 text-lg hover:bg-gray-100"
          >
            Quay lại
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-title px-6 py-2.5 text-lg font-semibold text-white transition hover:bg-navy disabled:opacity-60"
          >
            {submitting ? 'Đang xác nhận...' : 'Xác nhận'}
          </button>
        </div>

        <div className="text-center">
          <button
            type="button"
            onClick={handleResend}
            disabled={secondsLeft > 0 || resending}
            className="text-lg text-title hover:underline disabled:text-navy/50 disabled:no-underline"
          >
            {secondsLeft > 0 ? `Gửi lại mã sau ${secondsLeft} giây` : 'Gửi lại mã'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default VerifyCodeForm
