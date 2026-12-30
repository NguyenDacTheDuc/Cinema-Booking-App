import { useEffect, useState } from 'react'
import { getErrorMessage } from '../../api/axiosClient'
import { useAuth } from '../../hooks/useAuth'
import type { GoogleNextStep } from '../../types/auth'
import { loadGoogle, requestGoogleToken } from '../../utils/google'
import { GoogleIcon } from '../icons/Icons'

interface GoogleLoginButtonProps {
  // Gọi khi chưa đăng nhập được ngay: cần điền thêm thông tin hoặc nhập mật khẩu để liên kết
  onNextStep: (step: GoogleNextStep) => void
  // Trang bên ngoài hiện lỗi chung chỗ với lỗi của form
  onError: (message: string | null) => void
}

// Đặt cùng hàng với nút Đăng nhập / Đăng ký
function GoogleLoginButton({ onNextStep, onError }: GoogleLoginButtonProps) {
  const { loginWithGoogle } = useAuth()
  const [loading, setLoading] = useState(false)

  // Tải sẵn script khi mở trang: nếu bấm nút mới tải thì cửa sổ mở trễ, dễ bị trình duyệt chặn.
  // Tải lỗi thì bỏ qua, lúc bấm nút sẽ thử lại và báo lỗi
  useEffect(() => {
    loadGoogle().catch(() => {})
  }, [])

  async function handleClick() {
    onError(null)
    setLoading(true)
    try {
      let credential: string | null
      try {
        credential = await requestGoogleToken(await loadGoogle())
      } catch {
        onError('Không mở được cửa sổ Google. Vui lòng cho phép cửa sổ bật lên (popup) rồi thử lại')
        return
      }
      if (!credential) return

      // Đăng nhập được luôn thì user có giá trị, trang bên ngoài tự chuyển trang
      const step = await loginWithGoogle(credential)
      if (step) onNextStep(step)
    } catch (err) {
      onError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={loading}
      className="flex items-center gap-2 rounded border border-gray-300 bg-white px-4 py-2.5 text-lg transition hover:bg-gray-100 disabled:opacity-60"
    >
      <GoogleIcon className="size-6" />
      {loading ? 'Đang xử lý...' : 'Google'}
    </button>
  )
}

export default GoogleLoginButton
