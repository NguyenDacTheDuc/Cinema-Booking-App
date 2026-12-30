import { useEffect, useRef, useState } from 'react'
import { getErrorMessage } from '../../api/axiosClient'
import { useAuth } from '../../hooks/useAuth'
import type { GoogleNextStep } from '../../types/auth'
import { GOOGLE_CLIENT_ID, loadGoogle } from '../../utils/google'

interface GoogleLoginButtonProps {
  // Gọi khi chưa đăng nhập được ngay: cần điền thêm thông tin hoặc nhập mật khẩu để liên kết
  onNextStep: (step: GoogleNextStep) => void
}

// Nút do Google vẽ, đặt dưới form ở trang Đăng nhập và Đăng ký
function GoogleLoginButton({ onNextStep }: GoogleLoginButtonProps) {
  const { loginWithGoogle } = useAuth()
  const containerRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleCredential(credential: string) {
    setError(null)
    setLoading(true)
    try {
      // Đăng nhập được luôn thì user có giá trị, trang bên ngoài tự chuyển trang
      const step = await loginWithGoogle(credential)
      if (step) onNextStep(step)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  // Nút Google chỉ được cài một lần, nên qua ref này nó luôn gọi hàm của lần render mới nhất
  const handlerRef = useRef(handleCredential)
  useEffect(() => {
    handlerRef.current = handleCredential
  })

  useEffect(() => {
    let cancelled = false
    loadGoogle()
      .then((google) => {
        const container = containerRef.current
        if (cancelled || !container) return
        google.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: ({ credential }) => void handlerRef.current(credential),
        })
        google.renderButton(container, { theme: 'outline', size: 'large', text: 'continue_with', locale: 'vi', width: 280 })
      })
      .catch(() => {
        if (!cancelled) setError('Không tải được nút đăng nhập Google, vui lòng tải lại trang')
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="mt-8">
      <div className="flex items-center gap-4 text-navy/60">
        <span className="h-px flex-1 bg-gray-300" />
        hoặc
        <span className="h-px flex-1 bg-gray-300" />
      </div>
      {/* Giữ sẵn chiều cao để trang không bị giật khi nút hiện ra */}
      <div ref={containerRef} className="mt-6 flex min-h-11 justify-center" />
      {loading && <p className="mt-3 text-center text-navy/70">Đang đăng nhập...</p>}
      {error && <p className="mt-3 text-center text-red-600">{error}</p>}
    </div>
  )
}

export default GoogleLoginButton
