import prisma from '../../config/prisma';
import {
  CHAT_DAILY_LIMIT,
  CHAT_DAILY_LIMIT_ALL,
  CHAT_HISTORY_SIZE,
  CHAT_MAX_LENGTH,
  ONLINE_SALES_CUTOFF_MINUTES,
} from '../../config/constants';
import { AiMessage, isAiEnabled, startAiSession } from '../../utils/ai';
import { AppError } from '../../utils/appError';
import { formatDate, formatTime, getShowtimeStartAt } from '../../utils/dateTime';
import { getTodayDate } from '../../utils/getTodayDate';
import { maskPersonalInfo } from '../../utils/maskPersonalInfo';
import { getMovies } from '../movie/movieService';
import { buildSystemPrompt, getTimeNote, OFF_TOPIC_MARK, SITE_PAGES } from './chatPrompt';
import { chatTools, getMoviePath, runChatTool } from './chatTools';
import { ChatInput } from './chatValidator';

const MAX_ROUNDS = 4; // số lần gọi AI cho 1 câu hỏi
const MAX_HISTORY_LENGTH = 1000; // cắt bớt tin nhắn cũ quá dài

export const OFF_TOPIC_REPLY =
  'Mình chỉ hỗ trợ các câu hỏi về phim, suất chiếu, giá vé, bắp nước và cách đặt hoặc hủy vé tại Cinema Booking. Bạn muốn xem phim gì, mình tìm giúp nhé?';

export const FALLBACK_REPLY = `Trợ lý đang quá tải nên chưa trả lời được câu này (không tính vào lượt hỏi của bạn). Bạn thử lại sau nhé, hoặc xem nhanh tại:
- [Lịch chiếu](/showtimes)
- [Giá vé](/ticket-prices)
- [Bắp nước](/foods)
- [Hướng dẫn đặt và hủy vé](/booking-guide)`;

// ======================= Số lượt hỏi trong ngày =======================

async function getRemaining(userId: number): Promise<number> {
  const usage = await prisma.chatUsage.findUnique({ where: { userId_day: { userId, day: getTodayDate() } } });
  return Math.max(CHAT_DAILY_LIMIT - (usage?.count ?? 0), 0);
}

// Cập nhật có điều kiện nên gửi nhiều câu cùng lúc cũng không vượt được giới hạn
async function takeTurn(userId: number, day: Date) {
  await prisma.chatUsage.createMany({ data: { userId, day }, skipDuplicates: true });
  const { count } = await prisma.chatUsage.updateMany({
    where: { userId, day, count: { lt: CHAT_DAILY_LIMIT } },
    data: { count: { increment: 1 } },
  });
  if (count === 0) {
    throw new AppError(`Bạn đã dùng hết ${CHAT_DAILY_LIMIT} lượt hỏi hôm nay, mời bạn quay lại vào ngày mai`, 429);
  }
}

// ======================= Trả lời =======================

async function askAssistant({ message, history }: ChatInput): Promise<string> {
  const ask = startAiSession(chatTools);
  const messages: AiMessage[] = [
    { role: 'system', content: await buildSystemPrompt() },
    ...history
      .filter(({ content }) => content !== FALLBACK_REPLY)
      .slice(-CHAT_HISTORY_SIZE)
      .map(({ role, content }) => ({
        role,
        content: content === OFF_TOPIC_REPLY ? OFF_TOPIC_MARK : maskPersonalInfo(content.slice(0, MAX_HISTORY_LENGTH)),
      })),
    { role: 'user', content: `${getTimeNote()}\n${maskPersonalInfo(message)}` },
  ];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    // Lần cuối không cho gọi công cụ nữa để AI phải trả lời
    const { content, toolCalls } = await ask(messages, round < MAX_ROUNDS ? 'auto' : 'none');
    if (toolCalls.length === 0) return content;

    messages.push({ role: 'assistant', content, tool_calls: toolCalls });
    for (const call of toolCalls) {
      messages.push({ role: 'tool', tool_call_id: call.id, content: await runChatTool(call) });
    }
  }
  throw new Error('AI gọi công cụ quá nhiều lần');
}

// AI có thể viết sai link: chỉ giữ link tới trang, phim và suất chiếu có thật, link khác chỉ còn chữ.
// Link đặt vé được ghi lại giờ chiếu và rạp lấy từ database, nên chữ trên link luôn đúng với suất sẽ mở ra.
async function checkLinks(text: string): Promise<string> {
  // AI viết đường dẫn trần thì đổi thành [chữ](đường dẫn), link đã đúng dạng thì giữ nguyên
  const reply = text
    .replace(/\[[^\]\n]*\]\([^)\n]*\)|(?<![\w/.])\/(?:booking|movie)\/[\w-]+/g, (match) =>
      match.startsWith('[') ? match : `[Xem chi tiết](${match})`,
    )
    // "**Vé của tôi** (/account/tickets)" -> "[Vé của tôi](/account/tickets)"
    .replace(/(?<!\])(?:\*\*[^*\n]+\*\* ?)?\((\/[\w/-]+)\)/g, (match, path: string) =>
      SITE_PAGES.has(path) ? `[${SITE_PAGES.get(path)}](${path})` : match,
    );

  const showtimeIds = [...reply.matchAll(/\]\(\/booking\/(\d{1,9})\)/g)].map((match) => Number(match[1]));
  const showtimes = await prisma.showtime.findMany({
    where: { id: { in: showtimeIds } },
    select: { id: true, showDate: true, startTime: true, room: { select: { cinema: { select: { name: true } } } } },
  });
  const bookingLabels = new Map<string, string>();
  for (const { id, showDate, startTime, room } of showtimes) {
    if (Date.now() >= getShowtimeStartAt(showDate, startTime).getTime() - ONLINE_SALES_CUTOFF_MINUTES * 60 * 1000) continue;
    const [, month, day] = formatDate(showDate).split('-');
    bookingLabels.set(`/booking/${id}`, `Đặt vé ${formatTime(startTime)} ngày ${day}/${month}, ${room.cinema.name}`);
  }
  const moviePaths = new Set(reply.includes('](/movie/') ? (await getMovies({})).map((movie) => getMoviePath(movie.title)) : []);

  return reply.replace(/\[([^\]\n]*)\]\(([^)\n]*)\)/g, (_link, label: string, url: string) => {
    const text = bookingLabels.get(url) ?? label;
    return bookingLabels.has(url) || moviePaths.has(url) || SITE_PAGES.has(url) ? `[${text}](${url})` : text;
  });
}

// ======================= API =======================

// Công khai: web có bật trợ lý không. Có đăng nhập thì kèm số lượt hỏi còn lại hôm nay
export async function getConfig(userId: number | null) {
  const enabled = isAiEnabled();
  return {
    enabled,
    dailyLimit: CHAT_DAILY_LIMIT,
    maxLength: CHAT_MAX_LENGTH,
    remaining: enabled && userId !== null ? await getRemaining(userId) : null,
  };
}

// Khách đã đăng nhập: hỏi trợ lý. AI lỗi hoặc cả web hết lượt trong ngày thì trả lời bằng câu dự phòng, không trừ lượt
export async function answer(userId: number, input: ChatInput) {
  if (!isAiEnabled()) {
    throw new AppError('Trợ lý AI đang tạm ngừng', 503);
  }
  const day = getTodayDate();
  await takeTurn(userId, day);

  let reply: string;
  try {
    const total = await prisma.chatUsage.aggregate({ where: { day }, _sum: { count: true } });
    if ((total._sum.count ?? 0) > CHAT_DAILY_LIMIT_ALL) throw new Error('Cả website đã hết lượt hỏi AI hôm nay');
    const text = await askAssistant(input);
    reply = text.toUpperCase().includes(OFF_TOPIC_MARK) ? OFF_TOPIC_REPLY : await checkLinks(text);
  } catch (err) {
    console.error('Trợ lý AI:', err instanceof Error ? err.message : err);
    reply = FALLBACK_REPLY;
    await prisma.chatUsage.updateMany({ where: { userId, day, count: { gt: 0 } }, data: { count: { decrement: 1 } } });
  }
  return { reply, remaining: await getRemaining(userId) };
}
