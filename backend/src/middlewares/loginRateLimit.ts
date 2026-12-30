import { Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { LOGIN_WINDOW_MINUTES, MAX_FAILED_LOGINS_PER_ACCOUNT, MAX_FAILED_LOGINS_PER_IP } from '../config/constants';
import { getClientIp } from '../utils/clientIp';

const MS_PER_MINUTE = 60 * 1000;

// Chỉ đếm lần đăng nhập thất bại, đăng nhập đúng không bị tính.
// Số lần được lưu trong bộ nhớ server nên khởi động lại server là đếm lại từ đầu.
function createLoginLimiter(limit: number, getKey: (req: Request) => string) {
  return rateLimit({
    windowMs: LOGIN_WINDOW_MINUTES * MS_PER_MINUTE,
    limit,
    keyGenerator: getKey,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: `Bạn đã đăng nhập sai quá nhiều lần, vui lòng thử lại sau ${LOGIN_WINDOW_MINUTES} phút` },
  });
}

function getAccountKey(req: Request, email: string): string {
  return `${getClientIp(req)}|${email.toLowerCase()}`;
}

// Dò mật khẩu của một tài khoản. Tính theo cả IP lẫn email để người khác
// cố tình nhập sai cũng không khóa được chủ tài khoản đang dùng mạng khác.
const accountLimiter = createLoginLimiter(MAX_FAILED_LOGINS_PER_ACCOUNT, (req) => getAccountKey(req, req.body.email));

// Khôi phục mật khẩu xong thì xóa số lần nhập sai trước đó, để khách đăng nhập được ngay
export function clearFailedLogins(req: Request, email: string) {
  accountLimiter.resetKey(getAccountKey(req, email));
}

// Đặt sau validate(loginSchema) vì cần email hợp lệ trong req.body
export const loginRateLimit = [
  accountLimiter,
  // Một máy thử lần lượt nhiều tài khoản khác nhau
  createLoginLimiter(MAX_FAILED_LOGINS_PER_IP, getClientIp),
];

// Nhập mật khẩu để liên kết Google: request không có email nên chỉ tính theo IP
export const googleLinkRateLimit = createLoginLimiter(MAX_FAILED_LOGINS_PER_ACCOUNT, getClientIp);
