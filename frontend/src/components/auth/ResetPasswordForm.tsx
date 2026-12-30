import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { finishPasswordReset, resendResetCode } from '../../api/authApi'
import { getErrorMessage } from '../../api/axiosClient'
import type { PendingPasswordReset } from '../../types/auth'
import { cleanCode, CODE_LENGTH, CODE_VALID_MINUTES } from '../../utils/verificationCode'
import { EyeIcon, EyeOffIcon } from '../icons/Icons'
import ResendCodeButton from './ResendCodeButton'

const resetSchema = z
  .object({
    code: z.string().length(CODE_LENGTH, `Mã xác nhận gồm ${CODE_LENGTH} chữ số`),
    newPassword: z.string().min(6, 'Mật khẩu mới phải có ít nhất 6 ký tự'),
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Mật khẩu nhập lại không khớp',
    path: ['confirmPassword'],
  })

type ResetForm = z.infer<typeof resetSchema>

const inputClass =
  'w-full rounded border border-gray-300 bg-white px-4 py-2.5 text-lg focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40'

interface ResetPasswordFormProps {
  pending: PendingPasswordReset
  onDone: () => void
  onCancel: () => void
}

// Bước 2 của khôi phục mật khẩu: nhập mã trong email và mật khẩu mới
function ResetPasswordForm({ pending, onDone, onCancel }: ResetPasswordFormProps) {
  const [serverError, setServerError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({
    resolver: zodResolver(resetSchema),
    defaultValues: { code: '', newPassword: '', confirmPassword: '' },
  })

  async function onSubmit(data: ResetForm) {
    setServerError(null)
    setNotice(null)
    try {
      await finishPasswordReset({ resetId: pending.resetId, code: data.code, newPassword: data.newPassword })
      onDone()
    } catch (err) {
      setServerError(getErrorMessage(err))
    }
  }

  function handleResent(error: string | null) {
    setServerError(error)
    setNotice(error ? null : 'Đã gửi mã mới, mã cũ không còn dùng được.')
    if (!error) resetField('code')
  }

  const passwordType = showPassword ? 'text' : 'password'

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-center text-5xl">Đặt mật khẩu mới</h1>
      <p className="mt-4 text-center text-lg text-navy/70">
        Chúng tôi đã gửi mã {CODE_LENGTH} số tới <strong className="break-all">{pending.email}</strong>. Mã có hiệu lực trong{' '}
        {CODE_VALID_MINUTES} phút. Không thấy thư thì bạn kiểm tra cả mục Spam.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-6">
        <div>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="Mã xác nhận"
            {...register('code', {
              onChange: (e) => {
                e.target.value = cleanCode(e.target.value)
              },
              setValueAs: cleanCode,
            })}
            className={inputClass}
          />
          {errors.code && <p className="mt-1 text-red-600">{errors.code.message}</p>}
        </div>

        <div>
          <div className="relative">
            <input
              type={passwordType}
              placeholder="Mật khẩu mới"
              autoComplete="new-password"
              {...register('newPassword')}
              className={`${inputClass} pr-12`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 px-3 text-navy/70 hover:text-navy"
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          {errors.newPassword && <p className="mt-1 text-red-600">{errors.newPassword.message}</p>}
        </div>

        <div>
          <input
            type={passwordType}
            placeholder="Nhập lại mật khẩu mới"
            autoComplete="new-password"
            {...register('confirmPassword')}
            className={inputClass}
          />
          {errors.confirmPassword && <p className="mt-1 text-red-600">{errors.confirmPassword.message}</p>}
        </div>

        {serverError && <p className="text-center text-red-600">{serverError}</p>}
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
            disabled={isSubmitting}
            className="rounded bg-title px-6 py-2.5 text-lg font-semibold text-white transition hover:bg-navy disabled:opacity-60"
          >
            {isSubmitting ? 'Đang lưu...' : 'Đổi mật khẩu'}
          </button>
        </div>

        <ResendCodeButton resend={() => resendResetCode(pending.resetId)} onResult={handleResent} />
      </form>
    </div>
  )
}

export default ResetPasswordForm
