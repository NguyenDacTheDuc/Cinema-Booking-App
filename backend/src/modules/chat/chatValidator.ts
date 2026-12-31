import { z } from 'zod';
import { CHAT_MAX_LENGTH } from '../../config/constants';

export const chatSchema = z.object({
  message: z
    .string('Vui lòng nhập câu hỏi')
    .trim()
    .min(1, 'Vui lòng nhập câu hỏi')
    .max(CHAT_MAX_LENGTH, `Câu hỏi tối đa ${CHAT_MAX_LENGTH} ký tự`),
  // Các tin nhắn trước đó do trình duyệt giữ, server không lưu nội dung trò chuyện
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).max(20).default([]),
});

export type ChatInput = z.infer<typeof chatSchema>;
