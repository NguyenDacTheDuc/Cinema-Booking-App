import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/api';
import type {
  AuthResult,
  ChangePasswordInput,
  FinishPasswordResetInput,
  GoogleLinkInput,
  GoogleNextStep,
  GoogleRegisterInput,
  LoginInput,
  PendingPasswordReset,
  PendingRegistration,
  RegisterInput,
  UpdateProfileInput,
  User,
  VerifyRegistrationInput,
} from '../types/auth';

export async function login(input: LoginInput): Promise<AuthResult> {
  const res = await axiosClient.post<ApiResponse<AuthResult>>('/auth/login', input);
  return res.data.data;
}

// Bước 1: gửi thông tin đăng ký, backend gửi mã 6 số tới email
export async function register(input: RegisterInput): Promise<PendingRegistration> {
  const res = await axiosClient.post<ApiResponse<PendingRegistration>>('/auth/register', input);
  return res.data.data;
}

export async function resendCode(registrationId: string): Promise<void> {
  await axiosClient.post('/auth/register/resend', { registrationId });
}

// Bước 2: đúng mã thì tài khoản được tạo và đăng nhập luôn
export async function verifyRegistration(input: VerifyRegistrationInput): Promise<AuthResult> {
  const res = await axiosClient.post<ApiResponse<AuthResult>>('/auth/register/verify', input);
  return res.data.data;
}

// Đăng nhập bằng Google: đã liên kết thì trả về token, chưa thì trả về bước cần làm tiếp
export async function googleLogin(credential: string): Promise<AuthResult | Omit<GoogleNextStep, 'credential'>> {
  const res = await axiosClient.post<ApiResponse<AuthResult | Omit<GoogleNextStep, 'credential'>>>('/auth/google', { credential });
  return res.data.data;
}

export async function googleRegister(input: GoogleRegisterInput): Promise<AuthResult> {
  const res = await axiosClient.post<ApiResponse<AuthResult>>('/auth/google/register', input);
  return res.data.data;
}

export async function googleLink(input: GoogleLinkInput): Promise<AuthResult> {
  const res = await axiosClient.post<ApiResponse<AuthResult>>('/auth/google/link', input);
  return res.data.data;
}

// Khôi phục mật khẩu, bước 1: gửi mã 6 số tới email
export async function startPasswordReset(email: string): Promise<PendingPasswordReset> {
  const res = await axiosClient.post<ApiResponse<PendingPasswordReset>>('/auth/password-reset', { email });
  return res.data.data;
}

export async function resendResetCode(resetId: string): Promise<void> {
  await axiosClient.post('/auth/password-reset/resend', { resetId });
}

// Bước 2: đúng mã thì mật khẩu được đổi
export async function finishPasswordReset(input: FinishPasswordResetInput): Promise<void> {
  await axiosClient.post('/auth/password-reset/verify', input);
}

// Lấy thông tin người dùng đang đăng nhập (dựa vào token gắn sẵn trong axiosClient)
export async function getMe(): Promise<User> {
  const res = await axiosClient.get<ApiResponse<User>>('/auth/me');
  return res.data.data;
}

// Sửa hồ sơ của chính mình, trả về thông tin mới
export async function updateMe(input: UpdateProfileInput): Promise<User> {
  const res = await axiosClient.put<ApiResponse<User>>('/auth/me', input);
  return res.data.data;
}

// Đổi mật khẩu: các thiết bị khác bị đăng xuất, thiết bị này nhận token mới
export async function changePassword(input: ChangePasswordInput): Promise<AuthResult> {
  const res = await axiosClient.put<ApiResponse<AuthResult>>('/auth/password', input);
  return res.data.data;
}
