import { OAuth2Client, TokenPayload } from 'google-auth-library';
import { DEFAULT_GOOGLE_CLIENT_ID } from '../config/constants';
import { AppError } from './appError';

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID;
const client = new OAuth2Client();

export interface GoogleProfile {
  googleId: string;
  email: string;
  fullName: string;
}

// Kiểm tra mã đăng nhập (ID token) mà nút Google gửi về: đúng chữ ký của Google,
// cấp cho đúng web này (audience) và còn hạn. Chỉ tin thông tin lấy ra từ mã này,
// không tin email do frontend tự gửi lên.
export async function verifyGoogleToken(credential: string): Promise<GoogleProfile> {
  let payload: TokenPayload | undefined;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch (err) {
    // Ghi lại lý do để phân biệt mã sai/hết hạn với việc không kết nối được tới Google
    console.error('Không xác minh được mã Google:', err instanceof Error ? err.message.split('\n')[0]?.slice(0, 80) : 'không rõ');
    throw new AppError('Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn, vui lòng thử lại', 401);
  }

  if (!payload?.email || !payload.email_verified) {
    throw new AppError('Email của tài khoản Google này chưa được xác minh', 401);
  }
  return { googleId: payload.sub, email: payload.email, fullName: payload.name ?? '' };
}
