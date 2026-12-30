import { Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { EMAIL_WINDOW_MINUTES, MAX_EMAILS_PER_IP, MAX_REQUESTS_PER_EMAIL } from '../config/constants';
import { getClientIp } from '../utils/clientIp';

const MS_PER_MINUTE = 60 * 1000;

function createEmailLimiter(limit: number, getKey: (req: Request) => string) {
  return rateLimit({
    windowMs: EMAIL_WINDOW_MINUTES * MS_PER_MINUTE,
    limit,
    keyGenerator: getKey,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Bạn đã yêu cầu gửi mã quá nhiều lần, vui lòng thử lại sau' },
  });
}

// Đăng ký, khôi phục mật khẩu và gửi lại mã dùng chung một bộ đếm theo IP
const ipLimiter = createEmailLimiter(MAX_EMAILS_PER_IP, getClientIp);

const getEmail = (req: Request): string => req.body.email.toLowerCase();

// Đặt sau validate vì cần email hợp lệ trong req.body
export const registerRateLimit = [
  ipLimiter,
  // Không cho người lạ gửi liên tục vào hộp thư của một người
  createEmailLimiter(MAX_REQUESTS_PER_EMAIL, getEmail),
];
export const passwordResetRateLimit = [ipLimiter, createEmailLimiter(MAX_REQUESTS_PER_EMAIL, getEmail)];
export const resendCodeRateLimit = ipLimiter;
