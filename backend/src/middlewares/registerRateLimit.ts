import { Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { EMAIL_WINDOW_MINUTES, MAX_EMAILS_PER_IP, MAX_REGISTERS_PER_EMAIL } from '../config/constants';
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

// Đăng ký và gửi lại mã dùng chung một bộ đếm theo IP
const ipLimiter = createEmailLimiter(MAX_EMAILS_PER_IP, getClientIp);

// Đặt sau validate(registerSchema) vì cần email hợp lệ trong req.body
export const registerRateLimit = [
  ipLimiter,
  // Không cho người lạ gửi liên tục vào hộp thư của một người
  createEmailLimiter(MAX_REGISTERS_PER_EMAIL, (req) => req.body.email.toLowerCase()),
];
export const resendCodeRateLimit = ipLimiter;
