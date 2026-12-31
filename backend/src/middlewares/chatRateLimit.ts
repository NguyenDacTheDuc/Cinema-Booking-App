import { rateLimit } from 'express-rate-limit';
import { CHAT_PER_MINUTE } from '../config/constants';

// Đặt sau authenticate vì đếm theo tài khoản. Số câu hỏi trong ngày được đếm riêng trong database (bảng ChatUsage)
export const chatRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: CHAT_PER_MINUTE,
  keyGenerator: (req) => String(req.user!.userId),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Bạn hỏi hơi nhanh, vui lòng chờ khoảng 1 phút rồi gửi tiếp' },
});
