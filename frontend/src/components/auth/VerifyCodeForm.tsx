import { useState } from 'react'
import type { FormEvent } from 'react'
import { resendCode } from '../../api/authApi'
import { getErrorMessage } from '../../api/axiosClient'
import { useAuth } from '../../hooks/useAuth'
import type { PendingRegistration } from '../../types/auth'
import { cleanCode, CODE_LENGTH, CODE_VALID_MINUTES } from '../../utils/verificationCode'
import ResendCodeButton from './ResendCodeButton'

interface VerifyCodeFormProps {
  pending: PendingRegistration
  onCancel: () => void
}

// Hiện thay cho form Đăng ký sau khi backend đã gửi mã 6 số tới email
function VerifyCodeForm({ pending, onCancel }: VerifyCodeFormProps) {
  const { verifyRegistration } = useAuth()
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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

  function handleResent(error: string | null) {
    setError(error)
    setNotice(error ? null : 'Đã gửi mã mới, mã cũ không còn dùng được.')
    if (!error) setCode('')
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-center text-5xl">Xác nhận email</h1>
      <p className="mt-4 text-center text-lg text-navy/70">
        Chúng tôi đã gửi mã 6 số tới <strong className="break-all">{pending.email}</strong>. Mã có hiệu lực trong{' '}
        {CODE_VALID_MINUTES} phút. Không thấy thư thì bạn kiểm tra cả mục Spam.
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
          onChange={(e) => setCode(cleanCode(e.target.value))}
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

        <ResendCodeButton resend={() => resendCode(pending.registrationId)} onResult={handleResent} />
      </form>
    </div>
  )
}

export default VerifyCodeForm
