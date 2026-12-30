import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET as string;
const JWT_EXPIRES_IN = '7d';

export interface JwtPayload {
  userId: number;
  role: 'admin' | 'customer';
  tokenVersion?: number; // token cấp trước khi có trường này coi như 0
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

// Đổi mật khẩu thì tokenVersion của tài khoản tăng lên, các token cũ không dùng được nữa
export function isTokenCurrent(payload: JwtPayload, tokenVersion: number): boolean {
  return (payload.tokenVersion ?? 0) === tokenVersion;
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}
