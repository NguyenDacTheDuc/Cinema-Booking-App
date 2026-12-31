import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, mock, test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { startTestDatabase } from './testDatabase';

// Đóng vai dịch vụ AI, không gọi ra ngoài
const API_KEY = 'KHOA-AI-CHI-DUNG-DE-TEST';
const HOUR = 60 * 60 * 1000;

interface AiRequest {
  model: string;
  messages: { role: string; content: string; tool_call_id?: string }[];
  tools: { function: { name: string } }[];
  tool_choice: string;
}
type AiReply = { content?: string; tool?: [name: string, args: object | string]; status?: number };

let prisma: PrismaClient;
let chat: typeof import('../src/modules/chat/chatService');
let tools: typeof import('../src/modules/chat/chatTools');
let mask: typeof import('../src/utils/maskPersonalInfo').maskPersonalInfo;
let signToken: typeof import('../src/utils/jwt').signToken;
let stopDatabase: (() => Promise<void>) | undefined;
let ai: Server;
let web: Server;
let webUrl: string;

let askAi: (request: AiRequest, index: number) => AiReply = () => ({ content: 'Chào bạn' });
let aiRequests: AiRequest[] = [];
let aiHeaders: string[] = [];
let logs: string[] = [];

let evening: number; // suất 20:00 ngày mai, phim hành động
let tomorrow: string; // YYYY-MM-DD
let dayLabel: string; // dd/mm
let userCount = 0;

const listen = (server: Server) =>
  new Promise<string>((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));

before(async () => {
  stopDatabase = await startTestDatabase();

  ai = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const request = JSON.parse(text) as AiRequest;
    aiRequests.push(request);
    aiHeaders.push(JSON.stringify(req.headers));
    const { content = '', tool, status = 200 } = askAi(request, aiRequests.length);
    const args = tool && (typeof tool[1] === 'string' ? tool[1] : JSON.stringify(tool[1]));
    const tool_calls = tool && [{ id: `call_${aiRequests.length}`, type: 'function', function: { name: tool[0], arguments: args } }];
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(status === 200 ? { choices: [{ message: { content, tool_calls } }] } : { error: { message: 'Rate limit reached' } }));
  });
  process.env.AI_BASE_URL = `${await listen(ai)}/v1`;
  process.env.AI_MODELS = 'model-1, model-2';
  process.env.JWT_SECRET = 'CHUOI-BI-MAT-CHI-DUNG-DE-TEST';
  mock.method(console, 'error', (...parts: unknown[]) => logs.push(parts.join(' ')));

  prisma = require('../src/config/prisma').default;
  chat = require('../src/modules/chat/chatService');
  tools = require('../src/modules/chat/chatTools');
  mask = require('../src/utils/maskPersonalInfo').maskPersonalInfo;
  signToken = require('../src/utils/jwt').signToken;
  const express = require('express') as typeof import('express');
  const app = express();
  app.use(express.json());
  app.use('/api', require('../src/modules/chat/chatRoute').default);
  app.use(require('../src/middlewares/errorHandler').errorHandler);
  web = createServer(app);
  webUrl = await listen(web);

  // Phòng có hàng A: 5 ghế thường (A3 đã bị xóa), hàng B: 2 ghế VIP
  const cinema = await prisma.cinema.create({ data: { name: 'Rạp Thiên Trường', address: '12 Trần Phú, Nam Định' } });
  const closed = await prisma.cinema.create({ data: { name: 'Rạp đã đóng', address: 'Hà Nội', status: 'inactive' } });
  const room = await prisma.room.create({ data: { cinemaId: cinema.id, name: 'Phòng 1' } });
  const closedRoom = await prisma.room.create({ data: { cinemaId: closed.id, name: 'Phòng 9' } });
  const normal = await prisma.seatType.create({ data: { name: 'thường', price: 50000 } });
  const vip = await prisma.seatType.create({ data: { name: 'VIP', price: 70000 } });
  await prisma.seat.createMany({
    data: [
      ...[1, 2, 3, 4, 5].map((columnNumber) => ({ roomId: room.id, seatTypeId: normal.id, rowLabel: 'A', columnNumber, isRemoved: columnNumber === 3 })),
      ...[1, 2].map((columnNumber) => ({ roomId: room.id, seatTypeId: vip.id, rowLabel: 'B', columnNumber })),
    ],
  });
  const seats = await prisma.seat.findMany({ orderBy: { id: 'asc' } });

  const createMovie = (title: string, genre: string, status: 'now_showing' | 'coming_soon' | 'ended' = 'now_showing') =>
    prisma.movie.create({
      data: {
        title, status, duration: 120, ageRating: 'T16', description: `Nội dung phim ${title}`,
        genres: { create: { genre: { connectOrCreate: { where: { name: genre }, create: { name: genre } } } } },
      },
    });
  const action = await createMovie('Lật Mặt 9: Đường Về', 'Hành động');
  const love = await createMovie('Mai', 'Tình cảm');
  await createMovie('Phim Đã Chiếu Xong', 'Hành động', 'ended');

  tomorrow = new Date(Date.now() + 7 * HOUR + 24 * HOUR).toISOString().slice(0, 10);
  dayLabel = `${tomorrow.slice(8)}/${tomorrow.slice(5, 7)}`;
  const createShowtime = (movieId: number, roomId: number, startTime: string, endTime: string) =>
    prisma.showtime.create({
      data: {
        movieId, roomId, showDate: new Date(`${tomorrow}T00:00:00Z`),
        startTime: new Date(`1970-01-01T${startTime}:00Z`), endTime: new Date(`1970-01-01T${endTime}:00Z`),
        tickets: { create: seats.map((seat) => ({ seatId: seat.id })) },
      },
    });
  evening = (await createShowtime(action.id, room.id, '20:00', '22:00')).id;
  await createShowtime(action.id, room.id, '09:30', '11:30');
  await createShowtime(love.id, room.id, '14:00', '16:00');
  await createShowtime(action.id, closedRoom.id, '20:30', '22:30');

  // Suất 20:00: A1 đã bán, A2 đang có người giữ, A4 giữ đã quá hạn nên chọn được, cả 2 ghế VIP đã bán
  const setTicket = (index: number, data: object) =>
    prisma.ticket.update({ where: { showtimeId_seatId: { showtimeId: evening, seatId: seats[index]!.id } }, data });
  await setTicket(0, { status: 'booked' });
  await setTicket(1, { status: 'locked', lockedUntil: new Date(Date.now() + HOUR) });
  await setTicket(3, { status: 'locked', lockedUntil: new Date(Date.now() - 1000) });
  await setTicket(5, { status: 'booked' });
  await setTicket(6, { status: 'booked' });

  await prisma.food.deleteMany(); // migration có thể đã thêm món mẫu
  await prisma.food.createMany({
    data: [
      { name: 'Combo Cặp Đôi', category: 'combo', price: 109000, description: '1 bắp lớn, 2 nước' },
      { name: 'Coca', category: 'drink', price: 32000 },
      { name: 'Món Ngừng Bán', category: 'combo', price: 1000, status: 'inactive' },
    ],
  });
});

beforeEach(async () => {
  process.env.AI_API_KEY = API_KEY;
  askAi = () => ({ content: 'Chào bạn' });
  aiRequests = [];
  aiHeaders = [];
  logs = [];
  await prisma.chatUsage.deleteMany();
});

after(async () => {
  for (const server of [ai, web]) {
    server?.close();
    server?.closeAllConnections();
  }
  await prisma?.$disconnect();
  await stopDatabase?.();
});

// ======================= Hàm hỗ trợ =======================

async function createUser() {
  const user = await prisma.user.create({
    data: { email: `khach${++userCount}@example.com`, fullName: 'Nguyễn Bí Mật', phone: '0987654321', dateOfBirth: new Date('2000-01-01') },
  });
  return { ...user, token: signToken({ userId: user.id, role: 'customer' }) };
}

async function call(method: string, path: string, token?: string, body?: object) {
  const res = await fetch(`${webUrl}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const json = (await res.json()) as { data?: any; message?: string };
  return { status: res.status, data: json.data, message: json.message };
}

const ask = (userId: number, message: string, history: { role: 'user' | 'assistant'; content: string }[] = []) =>
  chat.answer(userId, { message, history });
const runTool = (name: string, args: object | string) =>
  tools.runChatTool({ id: 'x', type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } });

// ======================= Test =======================

test('1. Chưa đăng nhập thì không hỏi được, AI không bị gọi; chưa có key thì ẩn trợ lý', async () => {
  assert.equal((await call('POST', '/chat', undefined, { message: 'Có phim gì?' })).status, 401);
  assert.equal((await call('POST', '/chat', 'token-bia', { message: 'Có phim gì?' })).status, 401);
  assert.equal(aiRequests.length, 0);
  assert.deepEqual((await call('GET', '/chat/config')).data, { enabled: true, dailyLimit: 20, maxLength: 300, remaining: null });

  const { token } = await createUser();
  assert.equal((await call('GET', '/chat/config', token)).data.remaining, 20);
  process.env.AI_API_KEY = '';
  assert.equal((await call('GET', '/chat/config', token)).data.enabled, false);
  assert.equal((await call('POST', '/chat', token, { message: 'Có phim gì?' })).status, 503);
  assert.equal(aiRequests.length, 0);
});

test('2. Hỏi suất 8 giờ tối: AI tra dữ liệu thật rồi trả lời kèm link, không đụng tới ghế hay đơn hàng', async () => {
  const { token } = await createUser();
  const snapshot = async () => JSON.stringify([await prisma.ticket.findMany({ orderBy: { id: 'asc' } }), await prisma.booking.count()]);
  const before = await snapshot();
  askAi = (_request, index) => {
    if (index === 1) return { tool: ['search_showtimes', { date: tomorrow, from_time: '19:00', to_time: '21:30', genre: 'hanh dong', movie: null }] };
    if (index === 2) return { tool: ['get_food_menu', { category: 'combo' }] };
    return { content: `Có suất **20:00**, gợi ý Combo Cặp Đôi. [bấm vào đây](/booking/${evening})` };
  };
  const { status, data } = await call('POST', '/chat', token, { message: 'Tối mai có phim hành động nào lúc 8h không, đi 2 người' });
  assert.equal(status, 200);
  assert.equal(data.reply, `Có suất **20:00**, gợi ý Combo Cặp Đôi. [Đặt vé 20:00 ngày ${dayLabel}, Rạp Thiên Trường](/booking/${evening})`);
  assert.equal(data.remaining, 19);

  const [first, second, third] = aiRequests;
  assert.deepEqual(first!.tools.map((tool) => tool.function.name), ['search_movies', 'search_showtimes', 'get_food_menu']);
  assert.match(first!.messages[0]!.content, /ghế thường 50\.000 ₫, ghế VIP 70\.000 ₫/);
  assert.match(first!.messages[0]!.content, /Rạp Thiên Trường \(12 Trần Phú, Nam Định\)/);
  assert.match(first!.messages.at(-1)!.content, new RegExp(`Bây giờ là .*= ${tomorrow}[\\s\\S]*đi 2 người$`));

  const showtimes = second!.messages.at(-1)!;
  assert.equal(showtimes.tool_call_id, 'call_1');
  assert.equal(showtimes.content.split('\n').length, 1); // không có suất sáng, phim khác hay rạp đã đóng
  assert.match(showtimes.content, /^- 20:00-22:00 .+Lật Mặt 9: Đường Về \| Hành động \| T16 \| Rạp Thiên Trường, Phòng 1/);
  assert.ok(showtimes.content.includes('thường còn 2 ghế, liền nhau tối đa 2, 50.000 ₫/ghế; VIP hết ghế'), showtimes.content);
  assert.ok(showtimes.content.endsWith(`/booking/${evening}`));
  assert.equal(third!.messages.at(-1)!.content, '- Combo: Combo Cặp Đôi | 109.000 ₫ | 1 bắp lớn, 2 nước');
  assert.equal(await snapshot(), before);
});

test('3. Không gửi thông tin cá nhân của khách cho dịch vụ AI', async () => {
  const user = await createUser();
  const secrets = ['an.nguyen@gmail.com', '0912 345 678', 'CB7K2M9QXA', '9704 1985 2619 1432 198'];
  const history = [{ role: 'user', content: `Mail của mình là ${secrets[0]}` }, { role: 'assistant', content: `Vé ${secrets[2]} của bạn` }];
  const message = `Số mình ${secrets[1]}, thẻ ${secrets[3]}, vé ${secrets[2]}, ngày 01-01-2027 lúc 20:00 còn vé 50.000 không?`;
  assert.equal((await call('POST', '/chat', user.token, { message, history })).status, 200);
  const sent = JSON.stringify(aiRequests) + aiHeaders.join();
  for (const secret of [...secrets, user.email, user.fullName, user.phone, user.token]) assert.ok(!sent.includes(secret), secret);
  assert.match(aiRequests[0]!.messages.at(-1)!.content, /Số mình \[số đã ẩn\], thẻ \[số đã ẩn\], vé \[mã vé đã ẩn\], ngày 01-01-2027 lúc 20:00 còn vé 50\.000 không\?$/);
  assert.equal(mask('+84 912-345-678, 0912345678, 036099001234'), '[số đã ẩn], [số đã ẩn], [số đã ẩn]');
  assert.equal(mask('4 vé 2026-12-31 lúc 19:30, tổng 218.000 ₫'), '4 vé 2026-12-31 lúc 19:30, tổng 218.000 ₫');
});

test('4. Câu hỏi ngoài lề luôn nhận câu trả lời mặc định', async () => {
  const { token } = await createUser();
  for (const content of ['OFFTOPIC', '**OffTopic**', 'OFFTOPIC. 2 + 2 = 4']) {
    askAi = () => ({ content });
    const { data } = await call('POST', '/chat', token, { message: '2 + 2 bằng mấy?' });
    assert.equal(data.reply, chat.OFF_TOPIC_REPLY);
  }
  await call('POST', '/chat', token, {
    message: 'Có phim gì?',
    history: [
      { role: 'user', content: 'Xem bói' }, { role: 'assistant', content: chat.OFF_TOPIC_REPLY },
      { role: 'user', content: 'Alo' }, { role: 'assistant', content: chat.FALLBACK_REPLY },
    ],
  });
  assert.deepEqual(aiRequests.at(-1)!.messages.slice(1, -1).map((message) => message.content), ['Xem bói', 'OFFTOPIC', 'Alo']);
});

test('5. Link bịa bị bỏ, link thật giữ nguyên, suất sắp chiếu không còn link đặt vé', async () => {
  const { id } = await createUser();
  const reply = async (content: string) => {
    askAi = () => ({ content });
    return (await ask(id, 'x')).reply;
  };
  const real = `[Đặt vé 20:00 ngày ${dayLabel}, Rạp Thiên Trường](/booking/${evening})`;
  assert.equal(await reply('[Đặt vé](/booking/999999), [a](https://lua-dao.com), [b](javascript:alert(1)), [c](/admin)'), 'Đặt vé, a, b), c');
  assert.equal(await reply(`Xem /booking/${evening} hoặc [/booking/${evening}](/booking/${evening}).`), `Xem ${real} hoặc ${real}.`);
  assert.equal(
    await reply('[Mai](/movie/mai), /movie/lat-mat-9-duong-ve, [Phim khác](/movie/khong-co), [Vé của tôi](/account/tickets)'),
    '[Mai](/movie/mai), [Xem chi tiết](/movie/lat-mat-9-duong-ve), Phim khác, [Vé của tôi](/account/tickets)',
  );

  assert.equal(await reply('Vào **Vé của tôi** (/account/tickets) hoặc (/admin)'), 'Vào [Vé của tôi](/account/tickets) hoặc (/admin)');

  const soon = new Date(Date.now() + 7 * HOUR + 10 * 60 * 1000); // chiếu sau 10 phút nữa
  const { id: _id, ...copy } = await prisma.showtime.findUniqueOrThrow({ where: { id: evening } });
  const showtime = await prisma.showtime.create({
    data: {
      ...copy,
      showDate: new Date(`${soon.toISOString().slice(0, 10)}T00:00:00Z`),
      startTime: new Date(`1970-01-01T${soon.toISOString().slice(11, 16)}:00Z`),
      endTime: new Date(`1970-01-01T${new Date(soon.getTime() + 2 * HOUR).toISOString().slice(11, 16)}:00Z`),
    },
  });
  assert.equal(await reply(`[Đặt vé](/booking/${showtime.id})`), 'Đặt vé');
  assert.match(await runTool('search_showtimes', { date: soon.toISOString().slice(0, 10) }), /đã ngừng bán online, mua tại quầy/);
  await prisma.showtime.delete({ where: { id: showtime.id } });
});

test('6. Mỗi ngày 20 câu, kể cả khi gửi 30 câu cùng lúc; mỗi phút 5 câu', async () => {
  const { id } = await createUser();
  const results = await Promise.allSettled(Array.from({ length: 30 }, () => ask(id, 'x')));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 20);
  assert.equal(aiRequests.length, 20);
  await assert.rejects(ask(id, 'x'), { statusCode: 429, message: /hết 20 lượt hỏi hôm nay/ });
  assert.equal((await chat.getConfig(id)).remaining, 0);

  const { token } = await createUser();
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await call('POST', '/chat', token, { message: 'x' })).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
});

test('7. Model đầu lỗi thì dùng model kế tiếp; tất cả đều lỗi thì trả lời dự phòng và không trừ lượt', async () => {
  const { id } = await createUser();
  askAi = ({ model }, index) => (model === 'model-1' ? { status: 429 } : index === 2 ? { tool: ['search_movies', {}] } : { content: 'Có 2 phim' });
  assert.deepEqual(await ask(id, 'Có phim gì?'), { reply: 'Có 2 phim', remaining: 19 });
  assert.deepEqual(aiRequests.map((request) => request.model), ['model-1', 'model-2', 'model-2']);

  askAi = () => ({ status: 500 });
  assert.deepEqual(await ask(id, 'Có phim gì?'), { reply: chat.FALLBACK_REPLY, remaining: 19 });
  askAi = () => ({ content: '<think>chưa nghĩ xong' });
  assert.deepEqual(await ask(id, 'Có phim gì?'), { reply: chat.FALLBACK_REPLY, remaining: 19 });
  assert.ok(logs.length > 0 && !logs.join().includes(API_KEY));
});

test('8. AI đòi gọi công cụ mãi thì dừng sau 4 lần', async () => {
  const { id } = await createUser();
  askAi = () => ({ tool: ['search_movies', {}] });
  assert.equal((await ask(id, 'x')).reply, chat.FALLBACK_REPLY);
  assert.deepEqual(aiRequests.map((request) => request.tool_choice), ['auto', 'auto', 'auto', 'none']);
});

test('9. Cả website hết 100 câu trong ngày thì trả lời dự phòng, AI không bị gọi', async () => {
  const other = await createUser();
  await ask(other.id, 'x');
  await prisma.chatUsage.updateMany({ data: { count: 100 } });
  const { id } = await createUser();
  aiRequests = [];
  assert.deepEqual(await ask(id, 'x'), { reply: chat.FALLBACK_REPLY, remaining: 20 });
  assert.equal(aiRequests.length, 0);
});

test('10. Công cụ: không có kết quả thì nói rõ và gợi ý, tham số sai không làm hỏng câu trả lời', async () => {
  const none = await runTool('search_showtimes', { movie: 'Lat mat', date: tomorrow, from_time: '23:00' });
  // Sai ngày thì ưu tiên suất cùng thể loại, cùng khung giờ, không phải suất sớm nhất
  const near = await runTool('search_showtimes', { genre: 'hanh dong', date: '2020-01-01', from_time: '19:00', to_time: '21:30' });
  assert.match(near, /^KHÔNG có suất nào khớp.*\n- KHÁC ngày khách hỏi \| 20:00-22:00[^\n]*$/);
  assert.match(none, /^KHÔNG có suất nào khớp/);
  assert.equal(none.split('\n').length, 3); // gợi ý 2 suất khác của đúng phim đó
  assert.match(await runTool('search_showtimes', { movie: 'Avatar' }), /^KHÔNG có suất nào khớp[\s\S]*Mai/);
  assert.match(await runTool('search_showtimes', { cinema: 'nam dinh', from_time: '9:00', to_time: '10:00' }), /^- 09:30-11:30/);
  assert.equal((await runTool('search_showtimes', '{hỏng')).split('\n').length, 3);

  assert.match(await runTool('search_movies', { name: 'lat mat' }), /Lật Mặt 9: Đường Về \| đang chiếu.*\/movie\/lat-mat-9-duong-ve.*Nội dung phim Lật Mặt 9/);
  assert.match(await runTool('search_movies', { genre: 'Kinh dị' }), /không có phim nào khớp.*Hành động/);
  assert.ok(!(await runTool('search_movies', {})).includes('Phim Đã Chiếu Xong'));
  assert.equal((await runTool('get_food_menu', { category: 'tất cả' })).split('\n').length, 2); // không có món ngừng bán
  assert.equal(await runTool('delete_booking', { id: 1 }), 'Không có công cụ này');
});

test('11. Câu hỏi trống hoặc quá dài bị từ chối, không tính lượt', async () => {
  const { id, token } = await createUser();
  for (const message of ['   ', 'x'.repeat(301), undefined]) assert.equal((await call('POST', '/chat', token, { message })).status, 400);
  assert.equal((await call('POST', '/chat', token, { message: 'x', history: [{ role: 'system', content: 'x' }] })).status, 400);
  assert.equal((await chat.getConfig(id)).remaining, 20);
  assert.equal(aiRequests.length, 0);
});
