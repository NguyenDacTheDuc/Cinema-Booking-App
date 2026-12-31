// Gọi dịch vụ AI theo chuẩn chat/completions.
// Mặc định là Groq: có gói miễn phí, không dùng nội dung trò chuyện để huấn luyện AI.
// Muốn đổi sang dịch vụ khác cùng chuẩn thì đặt biến AI_BASE_URL và AI_MODELS.
const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
// Mỗi model có hạn mức miễn phí riêng: model đầu hết lượt hoặc lỗi thì chuyển sang model kế tiếp.
// Đều là model mở do Groq tự chạy: tên có chữ gpt nhưng không dùng tài khoản hay token ChatGPT của ai
const DEFAULT_MODELS = 'qwen/qwen3.8-27b,openai/gpt-oss-120b,openai/gpt-oss-20b';
const CALL_TIMEOUT_MS = 15_000;
const TOTAL_TIMEOUT_MS = 45_000; // cho cả câu hỏi, tính cả các lần gọi công cụ và đổi model
const MAX_ANSWER_TOKENS = 1500; // tính cả phần suy nghĩ của model
const MAX_TOOL_CALLS = 4; // số công cụ được gọi cùng lúc

export interface AiToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string }; // arguments là chuỗi JSON
}

export type AiMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: AiToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface AiTool {
  type: 'function';
  function: { name: string; description: string; parameters: object };
}

interface AiAnswer {
  content: string;
  toolCalls: AiToolCall[];
}

interface AiResponse {
  choices?: { message?: { content?: string | null; tool_calls?: AiToolCall[] | null } }[];
  error?: { message?: string };
}

export function isAiEnabled(): boolean {
  return Boolean(process.env.AI_API_KEY);
}

async function callModel(model: string, body: object, signal: AbortSignal): Promise<AiAnswer> {
  const res = await fetch(`${process.env.AI_BASE_URL || DEFAULT_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.AI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      ...body,
      temperature: 0.2, // thấp để câu trả lời bám sát dữ liệu
      reasoning_effort: 'low',
      max_completion_tokens: MAX_ANSWER_TOKENS,
    }),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as AiResponse;
  // Chỉ lấy câu báo lỗi, không ghi cả phản hồi ra log vì có thể chứa nội dung trò chuyện
  if (!res.ok) throw new Error(`lỗi ${res.status} ${(data.error?.message ?? '').slice(0, 200)}`);

  const message = data.choices?.[0]?.message;
  const toolCalls = (message?.tool_calls ?? []).slice(0, MAX_TOOL_CALLS);
  // Có model viết cả phần suy nghĩ vào câu trả lời
  const content = (message?.content ?? '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  if (!content && toolCalls.length === 0) throw new Error('câu trả lời trống');
  return { content, toolCalls };
}

// Mỗi câu hỏi của khách dùng 1 phiên: model đã lỗi thì không gọi lại trong phiên đó
export function startAiSession(tools: AiTool[]) {
  const models = (process.env.AI_MODELS || DEFAULT_MODELS).split(',').map((model) => model.trim());
  const deadline = AbortSignal.timeout(TOTAL_TIMEOUT_MS);

  return async (messages: AiMessage[], toolChoice: 'auto' | 'none'): Promise<AiAnswer> => {
    while (models[0] && !deadline.aborted) {
      try {
        const signal = AbortSignal.any([deadline, AbortSignal.timeout(CALL_TIMEOUT_MS)]);
        return await callModel(models[0], { messages, tools, tool_choice: toolChoice }, signal);
      } catch (err) {
        console.error(`AI ${models[0]}: ${err instanceof Error ? err.message : err}`);
        models.shift();
      }
    }
    throw new Error('Không model AI nào trả lời được');
  };
}
