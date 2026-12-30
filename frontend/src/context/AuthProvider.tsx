import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import * as authApi from '../api/authApi'
import { TOKEN_KEY } from '../api/axiosClient'
import type { AuthResult, ChangePasswordInput, GoogleLinkInput, GoogleNextStep, GoogleRegisterInput, LoginInput, User, VerifyRegistrationInput } from '../types/auth'
import { AuthContext } from './authContext'

// Bọc toàn bộ app để mọi trang, mọi component đều biết ai đang đăng nhập
function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  // Có token đã lưu thì phải hỏi backend trước mới biết còn đăng nhập hay không
  const [loading, setLoading] = useState(() => localStorage.getItem(TOKEN_KEY) !== null)

  // Mở web (hoặc F5): nếu đã có token thì lấy lại thông tin người dùng.
  // Token hết hạn hoặc tài khoản bị khóa thì backend báo lỗi, ta xóa token đi.
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return

    authApi
      .getMe()
      .then(setUser)
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setLoading(false))
  }, [])

  // Lưu token và thông tin người dùng sau khi đăng nhập hoặc đăng ký thành công
  function saveSession(result: AuthResult) {
    localStorage.setItem(TOKEN_KEY, result.token)
    setUser(result.user)
    return result.user
  }

  async function login(input: LoginInput) {
    return saveSession(await authApi.login(input))
  }

  // Nhập đúng mã xác nhận thì backend trả luôn token, nên khách được đăng nhập ngay
  async function verifyRegistration(input: VerifyRegistrationInput) {
    return saveSession(await authApi.verifyRegistration(input))
  }

  // Trả về bước cần làm tiếp, hoặc null nếu đã đăng nhập xong
  async function loginWithGoogle(credential: string): Promise<GoogleNextStep | null> {
    const result = await authApi.googleLogin(credential)
    if ('nextStep' in result) return { ...result, credential }
    saveSession(result)
    return null
  }

  async function registerWithGoogle(input: GoogleRegisterInput) {
    return saveSession(await authApi.googleRegister(input))
  }

  async function linkGoogle(input: GoogleLinkInput) {
    return saveSession(await authApi.googleLink(input))
  }

  // Token cũ hết dùng được sau khi đổi mật khẩu nên phải lưu token mới
  async function changePassword(input: ChangePasswordInput) {
    return saveSession(await authApi.changePassword(input))
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY)
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        verifyRegistration,
        loginWithGoogle,
        registerWithGoogle,
        linkGoogle,
        changePassword,
        logout,
        updateUser: setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export default AuthProvider