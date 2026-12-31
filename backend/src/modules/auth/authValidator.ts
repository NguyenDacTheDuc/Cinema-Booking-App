import { z } from 'zod';

const phoneSchema = z.string().regex(/^0\d{9}$/, 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0');

export const registerSchema = z.object({
  email: z.email('Email không hợp lệ'),
  password: z.string().min(6, 'Mật khẩu phải có ít nhất 6 ký tự'),
  fullName: z.string().min(8, 'Vui lòng nhập tên đầy đủ'),
  phone: phoneSchema,
  dateOfBirth: z.iso.date('Ngày sinh không hợp lệ (định dạng YYYY-MM-DD)'),
});

export const resendCodeSchema = z.object({
  registrationId: z.uuid('Lần đăng ký không hợp lệ'),
});

export const verifyRegistrationSchema = resendCodeSchema.extend({
  code: z.string().regex(/^\d{6}$/, 'Mã xác nhận gồm 6 chữ số'),
});

export const loginSchema = z.object({
  email: z.email('Email không hợp lệ'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});

// credential: mã đăng nhập (access token) do cửa sổ Google trả về. Chỉ nhận ký tự của token vì mã được đưa vào header
export const googleLoginSchema = z.object({
  credential: z.string().regex(/^[\w.~+/=-]+$/, 'Mã đăng nhập Google không hợp lệ'),
});

export const googleRegisterSchema = googleLoginSchema.extend(
  registerSchema.pick({ fullName: true, phone: true, dateOfBirth: true }).shape,
);

export const googleLinkSchema = googleLoginSchema.extend(loginSchema.pick({ password: true }).shape);

// Frontend đã thu ảnh còn 256px nên chỉ vài chục KB; giới hạn này cũng nằm dưới mức 100 KB của express.json
const MAX_AVATAR_LENGTH = 80_000;

// "/9j/" là phần đầu của mọi file JPEG sau khi đổi sang base64
const avatarSchema = z
  .string()
  .max(MAX_AVATAR_LENGTH, 'Ảnh đại diện quá lớn')
  .regex(/^(data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2})?$/, 'Ảnh đại diện không hợp lệ');

// Không có dateOfBirth: ngày sinh chỉ chọn lúc đăng ký, gửi lên cũng bị bỏ qua
export const updateProfileSchema = z.object({
  avatar: avatarSchema.optional(), // rỗng là xóa ảnh
  gender: z.string().min(1, 'Giới tính không hợp lệ').optional(),
  phone: phoneSchema.optional(),
  fullName: z.string().min(8, 'Vui lòng nhập tên đầy đủ').optional(),
});

const newPasswordSchema = z.string().min(6, 'Mật khẩu mới phải có ít nhất 6 ký tự');

export const passwordResetSchema = loginSchema.pick({ email: true });

export const passwordResetResendSchema = z.object({
  resetId: z.uuid('Yêu cầu khôi phục mật khẩu không hợp lệ'),
});

export const passwordResetVerifySchema = passwordResetResendSchema.extend({
  code: verifyRegistrationSchema.shape.code,
  newPassword: newPasswordSchema,
});

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại'),
    newPassword: newPasswordSchema,
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại',
    path: ['newPassword'],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type ResendCodeInput = z.infer<typeof resendCodeSchema>;
export type VerifyRegistrationInput = z.infer<typeof verifyRegistrationSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;
export type GoogleRegisterInput = z.infer<typeof googleRegisterSchema>;
export type GoogleLinkInput = z.infer<typeof googleLinkSchema>;
export type PasswordResetInput = z.infer<typeof passwordResetSchema>;
export type PasswordResetResendInput = z.infer<typeof passwordResetResendSchema>;
export type PasswordResetVerifyInput = z.infer<typeof passwordResetVerifySchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
