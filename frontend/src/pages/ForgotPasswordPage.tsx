import { useState } from 'react'
import axios from 'axios'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, Navigate, useNavigate } from 'react-router'
import { startPasswordReset } from '../api/authApi'
import { getErrorMessage } from '../api/axiosClient'
import GoogleLoginButton from '../components/auth/GoogleLoginButton'
import GoogleNextStepForm from '../components/auth/GoogleNextStepForm'
import ResetPasswordForm from '../components/auth/ResetPasswordForm'
import { useAuth } from '../hooks/useAuth'
import type { GoogleNextStep, PendingPasswordReset } from '../types/auth'
import { getHomePath } from '../utils/redirect'

const emailSchema = z.object({
  email: z.string().trim().min(1, 'Vui lòng nhập email').pipe(z.email('Email không hợp lệ')),
})

type EmailForm = z.infer<typeof emailSchema>

function ForgotPasswordPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [serverError, setServerError] = useState<string | null>(null)
  // Tài khoản tạo bằng Google không có mật khẩu: hiện nút Google thay vì gửi mã
  const [isGoogleAccount, setIsGoogleAccount] = useState(false)
  const [googleStep, setGoogleStep] = useState<GoogleNextStep | null>(null)
  const [pending, setPending] = useState<PendingPasswordReset | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EmailForm>({ resolver: zodResolver(emailSchema) })

  if (user) {
    return <Navigate to={getHomePath(user.role)} replace />
  }

  if (googleStep) {
    return <GoogleNextStepForm step={googleStep} onCancel={() => setGoogleStep(null)} />
  }

  if (pending) {
    return (
      <ResetPasswordForm
        pending={pending}
        onDone={() => navigate('/login', { state: { notice: 'Đổi mật khẩu thành công, mời bạn đăng nhập lại.' } })}
        onCancel={() => setPending(null)}
      />
    )
  }

  async function onSubmit(data: EmailForm) {
    setServerError(null)
    setIsGoogleAccount(false)
    try {
      setPending(await startPasswordReset(data.email))
    } catch (err) {
      setServerError(getErrorMessage(err))
      setIsGoogleAccount(axios.isAxiosError(err) && err.response?.status === 409)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-center text-5xl">Khôi phục mật khẩu</h1>
      <p className="mt-4 text-center text-lg text-navy/70">Nhập email của bạn, chúng tôi sẽ gửi mã xác nhận để đặt mật khẩu mới.</p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-6">
        <div>
          <input
            type="email"
            placeholder="Email"
            autoComplete="email"
            {...register('email')}
            className="w-full rounded border border-gray-300 bg-white px-4 py-2.5 text-lg focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40"
          />
          {errors.email && <p className="mt-1 text-red-600">{errors.email.message}</p>}
        </div>

        {serverError && <p className="text-center text-red-600">{serverError}</p>}
        {isGoogleAccount && (
          <div className="flex justify-center">
            <GoogleLoginButton onNextStep={setGoogleStep} onError={setServerError} />
          </div>
        )}

        <div className="flex flex-col items-center gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-title px-6 py-2.5 text-lg font-semibold text-white transition hover:bg-navy disabled:opacity-60"
          >
            {isSubmitting ? 'Đang gửi mã...' : 'Gửi mã'}
          </button>
          <Link to="/login" className="text-lg text-title hover:underline">
            Quay lại đăng nhập
          </Link>
        </div>
      </form>
    </div>
  )
}

export default ForgotPasswordPage
