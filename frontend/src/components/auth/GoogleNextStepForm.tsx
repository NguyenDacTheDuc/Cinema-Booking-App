import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { getErrorMessage } from '../../api/axiosClient'
import { useAuth } from '../../hooks/useAuth'
import type { GoogleNextStep } from '../../types/auth'
import { isValidBirthDate, toIsoDate } from '../../utils/birthDate'
import BirthDateInput from '../common/BirthDateInput'

interface GoogleNextStepFormProps {
  step: GoogleNextStep
  onCancel: () => void
}

const inputClass =
  'w-full rounded border border-gray-300 bg-white px-4 py-2.5 text-lg focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40'

// Khớp với trang Đăng ký, bỏ email và mật khẩu vì đã có Google
const registerSchema = z.object({
  fullName: z.string().trim().min(8, 'Vui lòng nhập tên đầy đủ'),
  phone: z.string().trim().regex(/^0\d{9}$/, 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0'),
  dateOfBirth: z
    .string()
    .min(1, 'Vui lòng nhập ngày sinh')
    .refine(isValidBirthDate, 'Ngày sinh không hợp lệ (dd/mm/yyyy)'),
})

const linkSchema = z.object({
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
})

function FormButtons({ label, submitting, onCancel }: { label: string; submitting: boolean; onCancel: () => void }) {
  return (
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
        {submitting ? 'Đang xử lý...' : label}
      </button>
    </div>
  )
}

// Chưa có tài khoản: Google không cung cấp số điện thoại và ngày sinh nên khách điền thêm
function RegisterForm({ step, onCancel }: GoogleNextStepFormProps) {
  const { registerWithGoogle } = useAuth()
  const [serverError, setServerError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: step.fullName, phone: '', dateOfBirth: '' },
  })

  async function onSubmit(data: z.infer<typeof registerSchema>) {
    setServerError(null)
    try {
      await registerWithGoogle({
        credential: step.credential,
        fullName: data.fullName,
        phone: data.phone,
        dateOfBirth: toIsoDate(data.dateOfBirth) ?? '',
      })
    } catch (err) {
      setServerError(getErrorMessage(err))
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-6">
      <div>
        <input type="text" placeholder="Họ và tên" autoComplete="name" {...register('fullName')} className={inputClass} />
        {errors.fullName && <p className="mt-1 text-red-600">{errors.fullName.message}</p>}
      </div>
      <div>
        <input type="tel" placeholder="Số điện thoại" autoComplete="tel" {...register('phone')} className={inputClass} />
        {errors.phone && <p className="mt-1 text-red-600">{errors.phone.message}</p>}
      </div>
      <div>
        <Controller
          name="dateOfBirth"
          control={control}
          render={({ field }) => (
            <BirthDateInput value={field.value} onChange={field.onChange} onBlur={field.onBlur} inputRef={field.ref} />
          )}
        />
        {errors.dateOfBirth && <p className="mt-1 text-red-600">{errors.dateOfBirth.message}</p>}
      </div>
      {serverError && <p className="text-center text-red-600">{serverError}</p>}
      <FormButtons label="Hoàn tất" submitting={isSubmitting} onCancel={onCancel} />
    </form>
  )
}

// Email đã có tài khoản: nhập mật khẩu một lần để chứng minh là chủ tài khoản
function LinkForm({ step, onCancel }: GoogleNextStepFormProps) {
  const { linkGoogle } = useAuth()
  const [serverError, setServerError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof linkSchema>>({ resolver: zodResolver(linkSchema), defaultValues: { password: '' } })

  async function onSubmit(data: z.infer<typeof linkSchema>) {
    setServerError(null)
    try {
      await linkGoogle({ credential: step.credential, password: data.password })
    } catch (err) {
      setServerError(getErrorMessage(err))
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-6">
      <div>
        <input
          type="password"
          placeholder="Mật khẩu"
          autoComplete="current-password"
          {...register('password')}
          className={inputClass}
        />
        {errors.password && <p className="mt-1 text-red-600">{errors.password.message}</p>}
      </div>
      {serverError && <p className="text-center text-red-600">{serverError}</p>}
      <FormButtons label="Liên kết và đăng nhập" submitting={isSubmitting} onCancel={onCancel} />
    </form>
  )
}

// Hiện thay cho form Đăng nhập / Đăng ký khi khách đã chọn tài khoản Google nhưng còn thiếu một bước
function GoogleNextStepForm(props: GoogleNextStepFormProps) {
  const { nextStep, email } = props.step
  const isLink = nextStep === 'link'

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-center text-5xl">{isLink ? 'Liên kết Google' : 'Hoàn tất đăng ký'}</h1>
      <p className="mt-4 text-center text-lg text-navy/70">
        {isLink ? (
          <>
            Email <strong>{email}</strong> đã có tài khoản. Nhập mật khẩu của tài khoản đó một lần để liên kết, lần sau bạn
            chỉ cần bấm nút Google.
          </>
        ) : (
          <>
            Bạn đang đăng ký bằng <strong>{email}</strong>. Vui lòng điền thêm vài thông tin.
          </>
        )}
      </p>
      {isLink ? <LinkForm {...props} /> : <RegisterForm {...props} />}
    </div>
  )
}

export default GoogleNextStepForm
