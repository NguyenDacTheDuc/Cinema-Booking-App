import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { CODE_RESEND_SECONDS, CODE_VALID_MINUTES, MAX_CODE_ATTEMPTS, MAX_CODE_SENDS } from '../config/constants';
import { AppError } from './appError';

// Mã 6 số gửi qua email, dùng chung cho đăng ký và khôi phục mật khẩu

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

export function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * MS_PER_HOUR);
}

// Không lưu mã gốc. Dùng HMAC với khóa bí mật vì mã chỉ có 6 số,
// băm thường thì ai đọc được database cũng thử hết được các mã.
function hashCode(code: string): string {
  return createHmac('sha256', process.env.JWT_SECRET as string).update(code).digest('hex');
}

export function isCodeCorrect(code: string, codeHash: string): boolean {
  return timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(codeHash));
}

// Tạo mã mới kèm dữ liệu cần lưu vào database
export function createCode() {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const codeExpiresAt = new Date(Date.now() + CODE_VALID_MINUTES * MS_PER_MINUTE);
  return { code, data: { codeHash: hashCode(code), codeExpiresAt } };
}

// Điều kiện và dữ liệu cho câu update khi nhập mã / gửi lại mã.
// Điều kiện nằm ngay trong câu update nên gửi nhiều request cùng lúc cũng không vượt được giới hạn.
export function codeAttemptUpdate(id: string) {
  return {
    where: { id, attempts: { lt: MAX_CODE_ATTEMPTS }, codeExpiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  };
}

export function codeResendUpdate(id: string, codeData: { codeHash: string; codeExpiresAt: Date }) {
  const lastAllowed = new Date(Date.now() - CODE_RESEND_SECONDS * MS_PER_SECOND);
  return {
    where: { id, sendCount: { lt: MAX_CODE_SENDS }, lastSentAt: { lte: lastAllowed } },
    data: { ...codeData, attempts: 0, lastSentAt: new Date(), sendCount: { increment: 1 } },
  };
}

export function codeUsedUpError() {
  return new AppError('Mã đã hết hạn hoặc nhập sai quá nhiều lần, vui lòng gửi lại mã mới', 400);
}

export function wrongCodeError() {
  return new AppError('Mã xác nhận không đúng', 400);
}

export function resendRefusedError(sendCount: number) {
  return sendCount >= MAX_CODE_SENDS
    ? new AppError('Bạn đã yêu cầu gửi mã quá nhiều lần, vui lòng thực hiện lại từ đầu', 429)
    : new AppError(`Vui lòng đợi ${CODE_RESEND_SECONDS} giây giữa hai lần gửi mã`, 429);
}
