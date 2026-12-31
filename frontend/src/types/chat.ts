export interface ChatConfig {
  enabled: boolean; // false: server chưa có key AI, web ẩn trợ lý
  dailyLimit: number; // số câu mỗi khách được hỏi trong 1 ngày
  maxLength: number; // số ký tự tối đa của 1 câu hỏi
  remaining: number | null; // số câu còn lại hôm nay, null: chưa đăng nhập
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatReply {
  reply: string;
  remaining: number;
}
