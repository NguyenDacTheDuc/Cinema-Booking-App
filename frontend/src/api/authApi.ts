import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/api';
import type {
  AuthResult,
  ChangePasswordInput,
  GoogleLinkInput,
  GoogleNextStep,
  GoogleRegisterInput,
  LoginInput,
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

// Đổi mật khẩu (API backend sẽ bổ sung sau)
export async function changePassword(input: ChangePasswordInput): Promise<void> {
  await axiosClient.put('/auth/password', input);
}
