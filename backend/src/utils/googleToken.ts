import { DEFAULT_GOOGLE_CLIENT_ID } from '../config/constants';
import { AppError } from './appError';

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID;
const TOKEN_INFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const USER_INFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const TIMEOUT_MS = 10_000;

export interface GoogleProfile {
  googleId: string;
  email: string;
  fullName: string;
}

async function askGoogle<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    console.error('Không kết nối được tới Google:', err instanceof Error ? err.message : 'không rõ');
    throw new AppError('Chưa kết nối được tới Google, vui lòng thử lại sau', 503);
  }
  // Google trả lỗi 4xx khi mã sai, đã hết hạn hoặc bị thu hồi
  if (!res.ok) {
    throw new AppError('Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn, vui lòng thử lại', 401);
  }
  return (await res.json()) as T;
}

// Hỏi Google xem mã đăng nhập (access token) frontend gửi lên là của ai.
// Chỉ tin thông tin Google trả về, không tin email do frontend tự gửi lên.
export async function verifyGoogleToken(credential: string): Promise<GoogleProfile> {
  // Bắt buộc kiểm tra mã được cấp cho đúng web này (aud). Nếu bỏ qua, một web khác có nút Google
  // có thể lấy mã của khách bên họ để đăng nhập vào tài khoản của khách đó ở đây.
  const token = await askGoogle<{ aud?: string }>(TOKEN_INFO_URL, {
    method: 'POST',
    body: new URLSearchParams({ access_token: credential }),
  });
  if (token.aud !== GOOGLE_CLIENT_ID) {
    throw new AppError('Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn, vui lòng thử lại', 401);
  }

  const profile = await askGoogle<{ sub?: string; email?: string; email_verified?: boolean; name?: string }>(USER_INFO_URL, {
    headers: { Authorization: `Bearer ${credential}` },
  });
  if (!profile.sub || !profile.email || profile.email_verified !== true) {
    throw new AppError('Email của tài khoản Google này chưa được xác minh', 401);
  }
  return { googleId: profile.sub, email: profile.email, fullName: profile.name ?? '' };
}
