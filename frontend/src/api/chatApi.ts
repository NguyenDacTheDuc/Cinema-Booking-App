import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/api';
import type { ChatConfig, ChatMessage, ChatReply } from '../types/chat';

const HISTORY_SIZE = 10;

export async function getChatConfig(): Promise<ChatConfig> {
  const res = await axiosClient.get<ApiResponse<ChatConfig>>('/chat/config');
  return res.data.data;
}

// history: các tin nhắn trước đó, gửi kèm vì server không lưu nội dung trò chuyện
export async function sendChatMessage(message: string, history: ChatMessage[]): Promise<ChatReply> {
  const res = await axiosClient.post<ApiResponse<ChatReply>>('/chat', { message, history: history.slice(-HISTORY_SIZE) });
  return res.data.data;
}
