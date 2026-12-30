import { useEffect, useState } from 'react'
import { getErrorMessage } from '../../api/axiosClient'
import { CODE_RESEND_SECONDS } from '../../utils/verificationCode'

interface ResendCodeButtonProps {
  resend: () => Promise<void>
  onResult: (error: string | null) => void // null: đã gửi mã mới
}

// Nút gửi lại mã kèm đếm ngược, dùng chung cho đăng ký và khôi phục mật khẩu
function ResendCodeButton({ resend, onResult }: ResendCodeButtonProps) {
  const [secondsLeft, setSecondsLeft] = useState(CODE_RESEND_SECONDS)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (secondsLeft === 0) return
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  async function handleClick() {
    setSending(true)
    try {
      await resend()
      setSecondsLeft(CODE_RESEND_SECONDS)
      onResult(null)
    } catch (err) {
      onResult(getErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-3 text-lg">
      {secondsLeft > 0 && (
        <span className="text-navy/70">
          Gửi lại mã sau <strong className="tabular-nums text-navy">{secondsLeft}</strong> giây
        </span>
      )}
      <button
        type="button"
        onClick={handleClick}
        disabled={secondsLeft > 0 || sending}
        className="rounded border border-title px-4 py-2 text-title transition hover:bg-sky/10 disabled:border-gray-300 disabled:text-navy/40 disabled:hover:bg-transparent"
      >
        {sending ? 'Đang gửi...' : 'Gửi lại mã'}
      </button>
    </div>
  )
}

export default ResendCodeButton
