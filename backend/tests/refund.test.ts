import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, mock, test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { startTestDatabase } from './testDatabase';

// Đóng vai API hoàn tiền của VNPay và Gmail, không gọi ra ngoài
const SECRET = 'CHUOI-BI-MAT-CHI-DUNG-DE-TEST';
const PRICE = 50000;
const HOUR = 60 * 60 * 1000;

let prisma: PrismaClient;
let booking: typeof import('../src/modules/booking/bookingService');
let refund: typeof import('../src/modules/booking/refundService');
let checkIn: typeof import('../src/modules/booking/checkInService');
let payment: typeof import('../src/modules/payment/paymentService');
let vnpay: typeof import('../src/utils/vnpay');
let stopDatabase: (() => Promise<void>) | undefined;
let refundApi: Server;

let movieId: number;
let roomId: number;
let seatIds: number[];
let userCount = 0;

let refundCode = '00'; // mã VNPay giả sẽ trả lời
let refundRequests: Record<string, string>[] = [];
let emails: { to: string; subject: string; body: string }[] = [];
let gmailWorks = true;

before(async () => {
  stopDatabase = await startTestDatabase();

  refundApi = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text) as Record<string, string>;
    refundRequests.push(body);
    await new Promise((resolve) => setTimeout(resolve, 100)); // chậm một chút để 2 lần bấm chồng lên nhau
    const reply: Record<string, string> = {
      vnp_ResponseId: 'r1', vnp_Command: 'refund', vnp_ResponseCode: refundCode, vnp_Message: 'message', vnp_TmnCode: 'TESTCODE',
      vnp_TxnRef: body.vnp_TxnRef!, vnp_Amount: body.vnp_Amount!, vnp_BankCode: 'NCB', vnp_PayDate: '20270101000000',
      vnp_TransactionNo: '15000000', vnp_TransactionType: '02', vnp_TransactionStatus: '05', vnp_OrderInfo: body.vnp_OrderInfo!,
    };
    reply.vnp_SecureHash = vnpay.signVnpayApi(Object.values(reply), SECRET);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(reply));
  });
  await new Promise<void>((resolve) => refundApi.listen(0, '127.0.0.1', resolve));

  process.env.VNPAY_TMN_CODE = 'TESTCODE';
  process.env.VNPAY_HASH_SECRET = SECRET;
  process.env.VNPAY_API_URL = `http://127.0.0.1:${(refundApi.address() as AddressInfo).port}/`;
  for (const name of ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'EMAIL_FROM']) process.env[name] = 'test@example.com';

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('googleapis.com')) return realFetch(url, init);
    if (!gmailWorks) return new Response('lỗi', { status: 500 });
    if (String(url).includes('/token')) return Response.json({ access_token: 'x' });
    const mime = Buffer.from(JSON.parse(String(init!.body)).raw, 'base64url').toString();
    const [, subject] = mime.match(/Subject: =\?UTF-8\?B\?(.+?)\?=/)!;
    const [, html] = mime.match(/Content-Type: text\/html[\s\S]*?\r\n\r\n([A-Za-z0-9+/=\r\n]+)/)!;
    emails.push({
      to: mime.match(/^To: (.+)$/m)![1]!.trim(),
      subject: Buffer.from(subject!, 'base64').toString(),
      body: Buffer.from(html!, 'base64').toString() + (mime.includes('Content-ID: <ticket-qr>') ? '[QR]' : ''),
    });
    return Response.json({});
  };

  prisma = require('../src/config/prisma').default;
  booking = require('../src/modules/booking/bookingService');
  refund = require('../src/modules/booking/refundService');
  checkIn = require('../src/modules/booking/checkInService');
  payment = require('../src/modules/payment/paymentService');
  vnpay = require('../src/utils/vnpay');

  const cinema = await prisma.cinema.create({ data: { name: 'Rạp test', address: 'Địa chỉ test' } });
  const room = await prisma.room.create({ data: { cinemaId: cinema.id, name: 'Phòng 1' } });
  const seatType = await prisma.seatType.create({ data: { name: 'standard', price: PRICE } });
  await prisma.seat.createMany({
    data: [1, 2, 3].map((columnNumber) => ({ roomId: room.id, seatTypeId: seatType.id, rowLabel: 'A', columnNumber })),
  });
  seatIds = (await prisma.seat.findMany({ orderBy: { id: 'asc' } })).map((seat) => seat.id);
  movieId = (await prisma.movie.create({ data: { title: 'Phim <b>test</b>', duration: 120, status: 'now_showing' } })).id;
  roomId = room.id;
});

beforeEach(() => {
  refundCode = '00';
  refundRequests = [];
  emails = [];
  gmailWorks = true;
});

after(async () => {
  refundApi?.close();
  refundApi?.closeAllConnections();
  await prisma?.$disconnect();
  await stopDatabase?.();
});

// ======================= Hàm hỗ trợ =======================

async function createUser(): Promise<number> {
  const user = await prisma.user.create({
    data: { email: `khach${++userCount}@example.com`, fullName: 'Khách', phone: '0900000000', dateOfBirth: new Date('2000-01-01') },
  });
  return user.id;
}

// Suất chiếu bắt đầu sau msFromNow (cột DATE và TIME lưu theo giờ Việt Nam)
function showtimeAt(msFromNow: number) {
  const local = new Date(Date.now() + msFromNow + 7 * HOUR).toISOString();
  return {
    showDate: new Date(`${local.slice(0, 10)}T00:00:00Z`),
    startTime: new Date(`1970-01-01T${local.slice(11, 19)}Z`),
    endTime: new Date(new Date(`1970-01-01T${local.slice(11, 19)}Z`).getTime() + 2 * HOUR),
  };
}

const request = { get: () => undefined, ip: '127.0.0.1' };

// Đơn 2 ghế đã thanh toán, qua VNPay hoặc không
async function createPaidOrder({ online = false, hours = 48 } = {}) {
  const userId = await createUser();
  const showtime = await prisma.showtime.create({
    data: { movieId, roomId, ...showtimeAt(48 * HOUR), tickets: { create: seatIds.map((seatId) => ({ seatId })) } },
  });
  await booking.lockSeats(userId, showtime.id, { seatIds: seatIds.slice(0, 2) });
  const { id } = await booking.createBooking(userId, { showtimeId: showtime.id, foods: [] }, online ? 'pending' : 'confirmed');
  let sent: Record<string, string> = {};
  if (online) {
    sent = await startPayment(userId, id);
    assert.equal(await pay(sent), '00');
  }
  await prisma.showtime.update({ where: { id: showtime.id }, data: showtimeAt(hours * HOUR) });
  return { userId, id, showtimeId: showtime.id, sent };
}

async function startPayment(userId: number, id: number) {
  return Object.fromEntries(new URL(await payment.createPaymentUrl(userId, id, request)).searchParams) as Record<string, string>;
}

async function pay(sent: Record<string, string>) {
  const params = {
    vnp_Amount: sent.vnp_Amount!, vnp_ResponseCode: '00', vnp_TransactionNo: '14000000', vnp_TransactionStatus: '00', vnp_TxnRef: sent.vnp_TxnRef!,
  };
  return (await payment.handleIpn({ ...params, vnp_SecureHash: vnpay.signVnpayParams(params, SECRET) })).RspCode;
}

const getBooking = (id: number) => prisma.booking.findUniqueOrThrow({ where: { id }, include: { tickets: true, payments: { orderBy: { id: 'asc' } } } });
const listOrders = (status?: 'confirmed' | 'refund_pending') => booking.getAllBookings({ page: 1, pageSize: 50, search: '', status });

// Thư được gửi ngầm nên chờ một chút
async function waitForEmail(subject: string) {
  for (let i = 0; i < 100; i++) {
    const found = emails.find((email) => email.subject.includes(subject));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Không có thư "${subject}"`);
}

// ======================= Test =======================

test('1. Hủy vé đã trả: nhả cả 2 ghế ngay, chờ hoàn tiền, doanh thu trừ đơn đó', async () => {
  const { userId, id, showtimeId } = await createPaidOrder();
  const before = Number((await listOrders()).totalRevenue);
  const result = await refund.cancelPaidBooking(userId, id);
  assert.equal(result.status, 'refund_pending');
  assert.ok(result.cancelledAt);
  assert.equal(result.tickets.length, 2); // vẫn xem lại được ghế đã hủy
  assert.equal(before - Number((await listOrders()).totalRevenue), 2 * PRICE);
  const tickets = await prisma.ticket.findMany({ where: { showtimeId } });
  assert.ok(tickets.every((ticket) => ticket.status === 'available' && ticket.bookingId === null));
  const other = await createUser();
  assert.equal((await booking.lockSeats(other, showtimeId, { seatIds: seatIds.slice(0, 2) })).seats.length, 2);
});

test('2. Hạn hủy đúng 9 giờ trước giờ chiếu; vé đã soát, đơn chưa trả, đơn người khác thì không hủy được', async () => {
  const early = await createPaidOrder({ hours: 9 + 1 / 60 });
  assert.equal((await booking.getMyBookings(early.userId))[0]!.canCancel, true);
  assert.equal((await refund.cancelPaidBooking(early.userId, early.id)).status, 'refund_pending');

  const late = await createPaidOrder({ hours: 9 - 1 / 60 });
  assert.equal((await booking.getMyBookings(late.userId))[0]!.canCancel, false);
  await assert.rejects(refund.cancelPaidBooking(late.userId, late.id), { statusCode: 409 });

  const used = await createPaidOrder();
  await assert.rejects(refund.cancelPaidBooking(late.userId, used.id), { statusCode: 404 });
  await prisma.booking.update({ where: { id: used.id }, data: { checkedInAt: new Date() } });
  await assert.rejects(refund.cancelPaidBooking(used.userId, used.id), { statusCode: 409 });

  const { showtimeId } = await createPaidOrder();
  const userId = await createUser();
  await booking.lockSeats(userId, showtimeId, { seatIds: [seatIds[2]!] });
  const unpaid = await booking.createBooking(userId, { showtimeId, foods: [] }, 'pending');
  await assert.rejects(refund.cancelPaidBooking(userId, unpaid.id), { statusCode: 409 });
  // Ngược lại: nút "Hủy đơn" chưa thanh toán không hủy được vé đã trả tiền
  await assert.rejects(booking.cancelBooking(late.userId, late.id), { statusCode: 409 });
});

test('3. Bấm hủy 5 lần cùng lúc: chỉ 1 lần được; vé đã hủy không vào rạp được', async () => {
  const { userId, id } = await createPaidOrder({ hours: 9.5 });
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => refund.cancelPaidBooking(userId, id)));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const { bookingCode } = await getBooking(id);
  assert.equal((await checkIn.getCheckIn(bookingCode)).refusal, 'Vé này đã được khách hủy');
  await assert.rejects(checkIn.confirmCheckIn(bookingCode), { statusCode: 409 });
});

test('4. Khách hủy đúng lúc nhân viên soát vé (10 lượt): chỉ 1 bên được', async () => {
  // 06:00 ngày chiếu, suất 20:00: vừa soát vé được vừa còn hạn hủy
  const day = new Date(Date.now() + 48 * HOUR + 7 * HOUR).toISOString().slice(0, 10);
  let cancelWins = 0;
  for (let round = 0; round < 10; round++) {
    const { userId, id, showtimeId } = await createPaidOrder();
    await prisma.showtime.update({
      where: { id: showtimeId },
      data: { showDate: new Date(`${day}T00:00:00Z`), startTime: new Date('1970-01-01T20:00:00Z'), endTime: new Date('1970-01-01T22:00:00Z') },
    });
    const { bookingCode } = await getBooking(id);
    mock.timers.enable({ apis: ['Date'], now: new Date(`${day}T06:00:00+07:00`) });
    try {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const results = await Promise.allSettled([
        wait(round * 2).then(() => refund.cancelPaidBooking(userId, id)), // bấm hủy trễ dần để cả 2 bên đều có lúc tới trước
        checkIn.confirmCheckIn(bookingCode),
      ]);
      assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    } finally {
      mock.timers.reset();
    }
    const saved = await getBooking(id);
    if (saved.status === 'refund_pending') {
      cancelWins++;
      assert.equal(saved.checkedInAt, null);
    } else {
      assert.ok(saved.status === 'confirmed' && saved.checkedInAt && saved.tickets.length === 2);
    }
  }
  console.log(`Hủy thắng ${cancelWins}/10 lượt`);
});

test('5. Đơn không trả qua VNPay: admin xác nhận đã hoàn, chỉ 1 lần', async () => {
  const { userId, id } = await createPaidOrder();
  await assert.rejects(refund.refundBooking(id, 'manual'), { statusCode: 409 }); // khách chưa hủy
  await refund.cancelPaidBooking(userId, id);
  assert.ok((await listOrders('refund_pending')).items.some((item) => item.id === id));
  await assert.rejects(refund.refundBooking(id, 'vnpay'), { statusCode: 409 });
  const result = await refund.refundBooking(id, 'manual');
  assert.equal(result.status, 'refunded');
  assert.ok(result.refundedAt);
  await assert.rejects(refund.refundBooking(id, 'manual'), { statusCode: 409 });
  assert.equal((await listOrders('refund_pending')).items.some((item) => item.id === id), false);
});

test('6. Hoàn qua VNPay: gửi đúng giao dịch gốc, chữ ký đúng; bấm 2 lần chỉ gọi VNPay 1 lần', async () => {
  const { userId, id, sent } = await createPaidOrder({ online: true });
  await refund.cancelPaidBooking(userId, id);
  assert.equal((await getBooking(id)).payments[0]!.status, 'refund_required');

  const results = await Promise.allSettled([refund.refundBooking(id, 'vnpay'), refund.refundBooking(id, 'vnpay')]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(refundRequests.length, 1);

  const { vnp_SecureHash, ...body } = refundRequests[0]!;
  assert.equal(body.vnp_TxnRef, sent.vnp_TxnRef);
  assert.equal(body.vnp_TransactionDate, sent.vnp_CreateDate); // VNPay tìm giao dịch gốc theo giờ này
  assert.equal(body.vnp_Amount, String(2 * PRICE * 100));
  assert.equal(body.vnp_TransactionNo, '14000000');
  const order = ['RequestId', 'Version', 'Command', 'TmnCode', 'TransactionType', 'TxnRef', 'Amount', 'TransactionNo', 'TransactionDate', 'CreateBy', 'CreateDate', 'IpAddr', 'OrderInfo'];
  assert.equal(vnp_SecureHash, vnpay.signVnpayApi(order.map((name) => body[`vnp_${name}`]), SECRET));

  const saved = await getBooking(id);
  assert.equal(saved.status, 'refunded');
  assert.equal(saved.payments[0]!.status, 'refunded');
  assert.equal(saved.payments[0]!.refundMethod, 'vnpay');
  assert.equal(saved.payments[0]!.refundTransactionNo, '15000000');
});

test('7. VNPay từ chối hoàn: đơn giữ nguyên, admin vẫn hoàn thủ công được', async () => {
  const { userId, id } = await createPaidOrder({ online: true });
  await refund.cancelPaidBooking(userId, id);
  refundCode = '99';
  await assert.rejects(refund.refundBooking(id, 'vnpay'), { statusCode: 502 });
  assert.equal((await getBooking(id)).status, 'refund_pending');
  await refund.refundBooking(id, 'manual');
  const saved = await getBooking(id);
  assert.equal(saved.status, 'refunded');
  assert.equal(saved.payments[0]!.refundMethod, 'manual');
});

test('8. Trả tiền lần 2 sau khi đã hủy vé: không giao lại vé, phải hoàn cả 2 lần', async () => {
  const { showtimeId } = await createPaidOrder();
  const userId = await createUser();
  await booking.lockSeats(userId, showtimeId, { seatIds: [seatIds[2]!] });
  const { id } = await booking.createBooking(userId, { showtimeId, foods: [] }, 'pending');
  const [first, second] = [await startPayment(userId, id), await startPayment(userId, id)]; // mở 2 trang VNPay
  assert.equal(await pay(first), '00');
  await refund.cancelPaidBooking(userId, id);
  assert.equal(await pay(second), '00');
  const order = await getBooking(id);
  assert.equal(order.status, 'refund_pending');
  assert.deepEqual(order.payments.map((item) => item.status), ['refund_required', 'refund_required']);
  await refund.refundBooking(id, 'vnpay');
  assert.equal(refundRequests.length, 2);
  assert.equal((await getBooking(id)).status, 'refunded');
});

test('9. Email: gửi vé kèm QR đúng 1 lần khi trả tiền, báo khi hủy và khi hoàn tiền', async () => {
  const { userId, id, sent } = await createPaidOrder({ online: true });
  const { bookingCode } = await getBooking(id);
  const ticket = await waitForEmail(`Vé xem phim ${bookingCode}`);
  assert.equal(ticket.to, `khach${userCount}@example.com`);
  assert.ok(ticket.body.includes('[QR]') && ticket.body.includes('A1, A2') && ticket.body.includes(`/tickets/${id}`));
  assert.ok(ticket.body.includes('Phim &lt;b&gt;test&lt;/b&gt;')); // tên phim không chèn được HTML
  assert.equal(await pay(sent), '02'); // VNPay báo lại

  await refund.cancelPaidBooking(userId, id);
  const cancelled = await waitForEmail(`Đã hủy vé ${bookingCode}`);
  assert.ok(cancelled.body.includes('A1, A2') && !cancelled.body.includes('[QR]'));
  await refund.refundBooking(id, 'manual');
  await waitForEmail(`Đã hoàn tiền đơn ${bookingCode}`);
  assert.equal(emails.filter((email) => email.subject.includes(bookingCode)).length, 3);
});

test('10. Gmail bị lỗi: vẫn có vé, vẫn hủy và hoàn tiền được', async () => {
  gmailWorks = false;
  const { userId, id } = await createPaidOrder({ online: true });
  assert.equal((await getBooking(id)).status, 'confirmed');
  await refund.cancelPaidBooking(userId, id);
  assert.equal((await refund.refundBooking(id, 'manual')).status, 'refunded');
  assert.equal(emails.length, 0);
});
