import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { startTestDatabase } from './testDatabase';

let prisma: PrismaClient;
let booking: typeof import('../src/modules/booking/bookingService');
let checkIn: typeof import('../src/modules/booking/checkInService');
let stopDatabase: (() => Promise<void>) | undefined;

let movieId: number;
let roomId: number;
let seatIds: number[]; // 4 ghế của phòng
let userCount = 0;

const SEAT_PRICE = 50000;

before(async () => {
  stopDatabase = await startTestDatabase();
  // Nạp code sau khi DATABASE_URL đã trỏ vào database tạm
  prisma = require('../src/config/prisma').default;
  booking = require('../src/modules/booking/bookingService');
  checkIn = require('../src/modules/booking/checkInService');

  const cinema = await prisma.cinema.create({ data: { name: 'Rạp test', address: 'Địa chỉ test' } });
  const room = await prisma.room.create({ data: { cinemaId: cinema.id, name: 'Phòng 1' } });
  const seatType = await prisma.seatType.create({ data: { name: 'standard', price: SEAT_PRICE } });
  await prisma.seat.createMany({
    data: [1, 2, 3, 4].map((columnNumber) => ({ roomId: room.id, seatTypeId: seatType.id, rowLabel: 'A', columnNumber })),
  });
  const seats = await prisma.seat.findMany({ orderBy: { columnNumber: 'asc' } });
  const movie = await prisma.movie.create({ data: { title: 'Phim test', duration: 120, status: 'now_showing' } });

  roomId = room.id;
  movieId = movie.id;
  seatIds = seats.map((seat) => seat.id);
});

after(async () => {
  await prisma?.$disconnect();
  await stopDatabase?.();
});

// ======================= Hàm hỗ trợ =======================
// Mỗi test tự tạo khách và suất chiếu mới nên không ảnh hưởng lẫn nhau

async function createUsers(count: number): Promise<number[]> {
  return Promise.all(
    Array.from({ length: count }, async () => {
      const user = await prisma.user.create({
        data: {
          email: `khach${++userCount}@example.com`,
          fullName: 'Khách test',
          phone: '0900000000',
          dateOfBirth: new Date('2000-01-01'),
        },
      });
      return user.id;
    }),
  );
}

async function createShowtime(): Promise<number> {
  const showtime = await prisma.showtime.create({
    data: {
      movieId,
      roomId,
      showDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), // 2 ngày nữa, chưa ngừng bán
      startTime: new Date('1970-01-01T19:00:00Z'),
      endTime: new Date('1970-01-01T21:00:00Z'),
      tickets: { create: seatIds.map((seatId) => ({ seatId })) },
    },
  });
  return showtime.id;
}

// Thay cho việc ngồi chờ 5 phút: đẩy hạn giữ ghế về quá khứ
async function expireHolds(showtimeId: number) {
  await prisma.ticket.updateMany({
    where: { showtimeId, status: 'locked' },
    data: { lockedUntil: new Date(Date.now() - 1000) },
  });
}

const hold = (userId: number, showtimeId: number, seats: number[]) => booking.lockSeats(userId, showtimeId, { seatIds: seats });
const pay = (userId: number, showtimeId: number) => booking.createBooking(userId, { showtimeId, foods: [] });
const countHeld = (userId: number) => prisma.ticket.count({ where: { lockedByUserId: userId, status: 'locked' } });
const countSucceeded = (results: PromiseSettledResult<unknown>[]) => results.filter((r) => r.status === 'fulfilled').length;

// Mọi yêu cầu thất bại phải bị từ chối đúng mã lỗi, không phải do lỗi khác (ví dụ lỗi database)
function assertAllRejectedWith(results: PromiseSettledResult<unknown>[], statusCode: number) {
  for (const result of results) {
    if (result.status === 'rejected') {
      assert.equal(result.reason.statusCode, statusCode, String(result.reason));
    }
  }
}

// ======================= Test =======================

test('1. 20 người cùng giữ một ghế: 1 người được, 19 người bị báo lỗi 409', async () => {
  const users = await createUsers(20);
  const showtimeId = await createShowtime();
  const seatId = seatIds[0]!;

  const results = await Promise.allSettled(users.map((userId) => hold(userId, showtimeId, [seatId])));

  assert.equal(countSucceeded(results), 1);
  assertAllRejectedWith(results, 409);

  // Ghế trong database thuộc về đúng người được báo thành công
  const ticket = await prisma.ticket.findUniqueOrThrow({ where: { showtimeId_seatId: { showtimeId, seatId } } });
  assert.equal(ticket.status, 'locked');
  assert.equal(ticket.lockedByUserId, users[results.findIndex((r) => r.status === 'fulfilled')]);
});

test('2. Giữ 3 ghế, 1 ghế đã có người: không giữ được ghế nào', async () => {
  const [first, second] = (await createUsers(2)) as [number, number];
  const showtimeId = await createShowtime();
  await hold(first, showtimeId, [seatIds[1]!]);

  await assert.rejects(hold(second, showtimeId, seatIds.slice(0, 3)), { statusCode: 409 });

  assert.equal(await countHeld(second), 0);
  assert.equal(await countHeld(first), 1);
});

test('3. Quá 5 phút: người khác giữ được ghế đó', async () => {
  const [first, second] = (await createUsers(2)) as [number, number];
  const showtimeId = await createShowtime();
  const { holdMsLeft } = await hold(first, showtimeId, [seatIds[0]!]);

  // Hạn giữ đúng 5 phút (cho phép lệch vài giây do thời gian chạy test)
  assert.ok(holdMsLeft !== null && holdMsLeft <= 5 * 60_000 && holdMsLeft > 5 * 60_000 - 10_000, `holdMsLeft = ${holdMsLeft}`);
  // Chưa hết giờ thì chưa ai lấy được
  await assert.rejects(hold(second, showtimeId, [seatIds[0]!]), { statusCode: 409 });

  await expireHolds(showtimeId);
  await hold(second, showtimeId, [seatIds[0]!]);

  assert.equal(await countHeld(first), 0);
  assert.equal(await countHeld(second), 1);
});

test('4. Thanh toán khi đã hết giờ giữ: bị từ chối, không tạo đơn', async () => {
  const [userId] = (await createUsers(1)) as [number];
  const showtimeId = await createShowtime();
  await hold(userId, showtimeId, [seatIds[0]!]);
  await expireHolds(showtimeId);

  await assert.rejects(pay(userId, showtimeId), { statusCode: 400 });

  assert.equal(await prisma.booking.count({ where: { showtimeId } }), 0);
  assert.equal(await prisma.ticket.count({ where: { showtimeId, status: 'booked' } }), 0);
});

test('5. Bấm thanh toán 2 lần liên tiếp: chỉ có 1 đơn', async (t) => {
  const check = async (userId: number, showtimeId: number, results: PromiseSettledResult<unknown>[]) => {
    assert.equal(countSucceeded(results), 1);
    assertAllRejectedWith(results, 409);
    const bookings = await prisma.booking.findMany({ where: { userId, showtimeId }, include: { tickets: true } });
    assert.equal(bookings.length, 1);
    assert.equal(bookings[0]!.tickets.length, 2);
    assert.equal(Number(bookings[0]!.totalAmount), 2 * SEAT_PRICE);
  };

  await t.test('lần 2 bấm sau khi lần 1 xong', async () => {
    const [userId] = (await createUsers(1)) as [number];
    const showtimeId = await createShowtime();
    await hold(userId, showtimeId, seatIds.slice(0, 2));
    const first = await Promise.allSettled([pay(userId, showtimeId)]);
    const second = await Promise.allSettled([pay(userId, showtimeId)]);
    await check(userId, showtimeId, [...first, ...second]);
  });

  await t.test('2 lần bấm chạy cùng lúc (10 lượt)', async () => {
    for (let round = 0; round < 10; round++) {
      const [userId] = (await createUsers(1)) as [number];
      const showtimeId = await createShowtime();
      await hold(userId, showtimeId, seatIds.slice(0, 2));
      await check(userId, showtimeId, await Promise.allSettled([pay(userId, showtimeId), pay(userId, showtimeId)]));
    }
  });
});

test('6. Một người giữ ghế ở 2 suất chiếu: chỉ được 1 suất', async (t) => {
  await t.test('giữ suất thứ 2 khi đang giữ suất thứ 1', async () => {
    const [userId] = (await createUsers(1)) as [number];
    const [showtimeA, showtimeB] = [await createShowtime(), await createShowtime()];
    await hold(userId, showtimeA, [seatIds[0]!]);
    await assert.rejects(hold(userId, showtimeB, [seatIds[0]!]), { statusCode: 409 });
    assert.equal(await countHeld(userId), 1);
  });

  await t.test('giữ 2 suất cùng một lúc (10 lượt)', async () => {
    for (let round = 0; round < 10; round++) {
      const [userId] = (await createUsers(1)) as [number];
      const [showtimeA, showtimeB] = [await createShowtime(), await createShowtime()];
      const results = await Promise.allSettled([hold(userId, showtimeA, [seatIds[0]!]), hold(userId, showtimeB, [seatIds[0]!])]);
      assert.equal(countSucceeded(results), 1, 'phải có đúng 1 suất giữ được');
      assertAllRejectedWith(results, 409);
      assert.equal(await countHeld(userId), 1);
    }
  });
});

test('7. Soát vé: mỗi vé chỉ vào rạp được 1 lần', async (t) => {
  const HOUR = 60 * 60 * 1000;

  // Tạo 1 vé đã thanh toán có suất chiếu bắt đầu sau `startsIn` và dài 2 tiếng
  async function createPaidTicket(startsIn: number) {
    const [userId] = (await createUsers(1)) as [number];
    const showtimeId = await createShowtime();
    await hold(userId, showtimeId, [seatIds[0]!]);
    const { bookingCode } = await pay(userId, showtimeId);

    const start = new Date(Date.now() + startsIn + 7 * HOUR); // giờ Việt Nam
    const time = (value: Date) => new Date(`1970-01-01T${value.toISOString().slice(11, 16)}:00Z`);
    await prisma.showtime.update({
      where: { id: showtimeId },
      data: {
        showDate: new Date(start.toISOString().slice(0, 10)),
        startTime: time(start),
        endTime: time(new Date(start.getTime() + 2 * HOUR)),
      },
    });
    return bookingCode;
  }
  const isUsed = async (bookingCode: string) => (await prisma.booking.findUniqueOrThrow({ where: { bookingCode } })).checkedInAt !== null;

  await t.test('vé hợp lệ: vào được, quét lần 2 bị từ chối', async () => {
    const code = await createPaidTicket(0.5 * HOUR);
    assert.equal((await checkIn.getCheckIn(code)).refusal, null);
    assert.equal(await isUsed(code), false); // chỉ xem thì chưa tính là đã vào
    await checkIn.confirmCheckIn(code);
    assert.equal(await isUsed(code), true);
    await assert.rejects(checkIn.confirmCheckIn(code), { statusCode: 409, message: /đã được sử dụng/ });
  });

  await t.test('5 máy cùng quét 1 vé: chỉ 1 máy xác nhận được', async () => {
    const code = await createPaidTicket(0.5 * HOUR);
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => checkIn.confirmCheckIn(code)));
    assert.equal(countSucceeded(results), 1);
    assertAllRejectedWith(results, 409);
  });

  await t.test('đang chiếu vẫn vào được, chiếu xong hoặc chưa tới ngày thì không', async () => {
    await checkIn.confirmCheckIn(await createPaidTicket(-1 * HOUR));
    for (const [startsIn, message] of [[-3 * HOUR, /đã kết thúc/], [48 * HOUR, /Chưa tới ngày chiếu/]] as const) {
      const code = await createPaidTicket(startsIn);
      await assert.rejects(checkIn.confirmCheckIn(code), { statusCode: 409, message });
      assert.equal(await isUsed(code), false);
    }
  });

  await t.test('đơn chưa thanh toán và mã không tồn tại bị từ chối', async () => {
    const code = await createPaidTicket(0.5 * HOUR);
    await prisma.booking.update({ where: { bookingCode: code }, data: { status: 'pending' } });
    await assert.rejects(checkIn.confirmCheckIn(code), { statusCode: 409, message: /chưa được thanh toán/ });
    await assert.rejects(checkIn.confirmCheckIn('CB00000000'), { statusCode: 404 });
  });
});
