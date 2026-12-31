import { randomInt } from 'crypto';
import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { CANCEL_BEFORE_HOURS, SEAT_LOCK_MINUTES, ONLINE_SALES_CUTOFF_MINUTES, PAYMENT_GRACE_MINUTES, PAYMENT_MINUTES } from '../../config/constants';
import { AppError } from '../../utils/appError';
import { JwtPayload } from '../../utils/jwt';
import { formatDate, formatTime, getShowtimeStartAt } from '../../utils/dateTime';
import { BookingListQuery, LockSeatsInput, CreateBookingInput } from './bookingValidator';

const MS_PER_MINUTE = 60 * 1000;

const PENDING_BOOKING_MESSAGE =
  'Bạn có đơn đang chờ thanh toán, vui lòng vào Vé của tôi để thanh toán tiếp hoặc hủy đơn đó trước khi chọn ghế mới';

const SEATS_TAKEN_MESSAGE = 'Một số ghế bạn chọn vừa có người khác giữ hoặc đã được đặt, vui lòng chọn ghế khác';

// Mã đặt vé: "CB" + 8 ký tự ngẫu nhiên, ví dụ "CB7K2M9QXA".
// Bỏ các ký tự dễ đọc nhầm (0/O, 1/I/L) vì khách có thể đọc mã cho nhân viên tại quầy.
const BOOKING_CODE_PREFIX = 'CB';
const BOOKING_CODE_LENGTH = 8;
const BOOKING_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// Số lần sinh lại mã nếu trùng (gần như không xảy ra: có hơn 800 tỷ mã khác nhau)
const MAX_BOOKING_CODE_ATTEMPTS = 3;

// ======================= Dữ liệu trả về =======================

// Thông tin ghế kèm loại ghế và giá hiện tại
const seatSelect = {
  id: true,
  rowLabel: true,
  columnNumber: true,
  seatType: { select: { id: true, name: true, price: true } },
} satisfies Prisma.SeatSelect;

// Sắp vé theo hàng (A, B, C...) rồi theo số ghế
const ticketOrderBy = [{ seat: { rowLabel: 'asc' } }, { seat: { columnNumber: 'asc' } }] satisfies Prisma.TicketOrderByWithRelationInput[];

// Thông tin đầy đủ của 1 đơn đặt vé (dùng cho vé điện tử và lịch sử đặt vé)
export const bookingInclude = {
  showtime: {
    select: {
      id: true,
      showDate: true,
      startTime: true,
      endTime: true,
      movie: { select: { id: true, title: true, duration: true, ageRating: true, posterUrl: true } },
      room: {
        select: {
          id: true,
          name: true,
          cinema: { select: { id: true, name: true, address: true } },
        },
      },
    },
  },
  tickets: {
    select: {
      id: true,
      priceAtBooking: true,
      seat: {
        select: {
          id: true,
          rowLabel: true,
          columnNumber: true,
          seatType: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: ticketOrderBy,
  },
  foods: {
    select: { quantity: true, priceAtBooking: true, food: { select: { id: true, name: true } } },
    orderBy: { foodId: 'asc' },
  },
  payments: {
    select: {
      id: true,
      txnRef: true,
      amount: true,
      status: true,
      responseCode: true,
      transactionNo: true,
      bankCode: true,
      confirmedBy: true,
      createdAt: true,
      completedAt: true,
      refundMethod: true,
      refundTransactionNo: true,
      refundedAt: true,
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.BookingInclude;

// Admin xem tất cả đơn: kèm thêm người đặt
export const adminBookingInclude = {
  ...bookingInclude,
  user: { select: { id: true, email: true } },
} satisfies Prisma.BookingInclude;

type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

// Ghế lưu trong cột Booking.seats, cùng dạng với bookingInclude.tickets
export type BookedSeat = {
  id: number;
  priceAtBooking: string;
  seat: { id: number; rowLabel: string; columnNumber: number; seatType: { id: number; name: string } };
};

// Hạn cuối để khách hủy vé đã thanh toán
export function getCancelUntil(showtime: { showDate: Date; startTime: Date }): Date {
  return new Date(getShowtimeStartAt(showtime.showDate, showtime.startTime).getTime() - CANCEL_BEFORE_HOURS * 60 * MS_PER_MINUTE);
}

// Trả ngày giờ suất chiếu dạng "YYYY-MM-DD" và "HH:mm" (giống module showtime)
export function formatBooking<T extends BookingWithRelations>(booking: T) {
  const { seats, expiresAt, ...rest } = booking;
  // Hạn trả tiền trên VNPay. Trả số mili giây còn lại vì đồng hồ máy khách có thể lệch với server
  const payMsLeft =
    booking.status === 'pending' && expiresAt
      ? Math.max(expiresAt.getTime() - PAYMENT_GRACE_MINUTES * MS_PER_MINUTE - Date.now(), 0)
      : null;
  // Đơn hết hạn hoặc đã hủy thì ghế đã nhả (có thể đã thuộc về người khác): hiện lại ghế lúc tạo đơn
  const released = booking.status !== 'pending' && booking.status !== 'confirmed';
  // Vé đã thanh toán và chưa dùng: hạn hủy, và bây giờ còn hủy được không (theo đồng hồ server)
  const cancelUntil = booking.status === 'confirmed' && !booking.checkedInAt ? getCancelUntil(booking.showtime) : null;
  return {
    ...rest,
    payMsLeft,
    cancelUntil,
    canCancel: cancelUntil !== null && new Date() <= cancelUntil,
    tickets: released && seats ? (seats as BookedSeat[]) : booking.tickets,
    showtime: {
      ...booking.showtime,
      showDate: formatDate(booking.showtime.showDate),
      startTime: formatTime(booking.showtime.startTime),
      endTime: formatTime(booking.showtime.endTime),
    },
  };
}

// ======================= Hàm hỗ trợ =======================

// Thời gian giữ ghế còn lại. Trả kèm lockedUntil vì đồng hồ máy khách có thể lệch với server,
// frontend đếm ngược theo số này mới đúng.
function getHoldMsLeft(lockedUntil: Date | null): number | null {
  return lockedUntil && Math.max(lockedUntil.getTime() - Date.now(), 0);
}

// Sinh mã đặt vé ngẫu nhiên (randomInt của crypto, không đoán trước được như Math.random)
function generateBookingCode(): string {
  let code = BOOKING_CODE_PREFIX;
  for (let i = 0; i < BOOKING_CODE_LENGTH; i++) {
    code += BOOKING_CODE_CHARS[randomInt(BOOKING_CODE_CHARS.length)];
  }
  return code;
}

// Dữ liệu của 1 vé khi được nhả ra cho người khác
export const RELEASED_TICKET = {
  status: 'available',
  lockedByUserId: null,
  lockedUntil: null,
  bookingId: null,
  priceAtBooking: null,
} as const;

// Prisma P2002: trùng giá trị cột unique. Lúc tạo đơn chỉ có thể là trùng mã đặt vé.
function isDuplicateBookingCode(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

// Prisma P2034: transaction thất bại do xung đột ghi hoặc deadlock
// (xảy ra khi nhiều người tranh cùng ghế trong cùng một khoảnh khắc)
export function isWriteConflict(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034';
}

async function findShowtimeOrThrow(showtimeId: number) {
  const showtime = await prisma.showtime.findUnique({
    where: { id: showtimeId },
    select: { id: true, showDate: true, startTime: true },
  });
  if (!showtime) {
    throw new AppError('Không tìm thấy suất chiếu', 404);
  }
  return showtime;
}

// Nhả các ghế đã hết thời gian giữ của 1 suất chiếu (UC20).
// Chạy mỗi khi đọc sơ đồ ghế thay vì dùng cron, cùng cách làm với Movie và Showtime.
async function releaseExpiredLocks(showtimeId: number) {
  await prisma.ticket.updateMany({
    where: { showtimeId, status: 'locked', lockedUntil: { lte: new Date() } },
    data: RELEASED_TICKET,
  });
}

// Đổi các đơn quá hạn thanh toán sang "hết hạn". Chạy mỗi khi đọc đơn, giống cách nhả ghế ở trên.
// Ghế của đơn có cùng hạn (lockedUntil = expiresAt) nên lúc này cũng đã được nhả.
async function expirePendingBookings(where: Prisma.BookingWhereInput) {
  await prisma.booking.updateMany({
    where: { ...where, status: 'pending', expiresAt: { lte: new Date() } },
    data: { status: 'expired' },
  });
}

// Khóa dòng của khách: các yêu cầu giữ ghế, đặt vé của cùng 1 người phải chạy lần lượt.
async function lockUser(tx: Prisma.TransactionClient, userId: number) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
}

// Các ghế khách đang giữ (còn hạn) ở 1 suất chiếu, kèm tổng tiền tạm tính
async function getMyHold(userId: number, showtimeId: number) {
  const tickets = await prisma.ticket.findMany({
    where: { showtimeId, lockedByUserId: userId, status: 'locked', lockedUntil: { gt: new Date() } },
    select: { lockedUntil: true, seat: { select: seatSelect } },
    orderBy: ticketOrderBy,
  });

  const totalAmount = tickets.reduce((sum, ticket) => sum.plus(ticket.seat.seatType.price), new Prisma.Decimal(0));

  return {
    showtimeId,
    // Các ghế giữ cùng lúc nên có chung hạn giữ, frontend dùng để đếm ngược
    lockedUntil: tickets[0]?.lockedUntil ?? null,
    holdMsLeft: getHoldMsLeft(tickets[0]?.lockedUntil ?? null),
    seats: tickets.map((ticket) => ticket.seat),
    totalAmount,
  };
}

// Thông báo khi thanh toán mà không còn ghế nào đang giữ:
// - Vừa thanh toán xong (bấm nút thanh toán lần 2) -> báo đã thanh toán
// - Còn lại: chưa giữ ghế hoặc đã hết thời gian giữ
async function getMissingHoldError(userId: number, showtimeId: number): Promise<AppError> {
  const pendingBooking = await prisma.booking.findFirst({
    where: { userId, showtimeId, status: 'pending', expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  if (pendingBooking) {
    return new AppError(PENDING_BOOKING_MESSAGE, 409);
  }
  const recentBooking = await prisma.booking.findFirst({
    where: {
      userId,
      showtimeId,
      status: 'confirmed',
      createdAt: { gte: new Date(Date.now() - SEAT_LOCK_MINUTES * MS_PER_MINUTE) },
    },
    select: { id: true },
  });
  if (recentBooking) {
    return new AppError('Bạn đã thanh toán cho các ghế này, vui lòng xem lại trong lịch sử đặt vé', 409);
  }
  return new AppError('Bạn chưa giữ ghế nào hoặc thời gian giữ ghế đã hết, vui lòng chọn lại ghế', 400);
}

// Dùng nội bộ: báo cho createBooking biết có ghế bị mất quyền giữ ngay lúc thanh toán
class HoldLostError extends Error {}

export async function findBookingDetail(id: number) {
  const booking = await prisma.booking.findUniqueOrThrow({
    where: { id },
    include: bookingInclude,
  });
  return formatBooking(booking);
}

// ======================= API =======================

// Công khai: sơ đồ ghế của 1 suất chiếu kèm trạng thái từng ghế.
// Không trả lockedByUserId để không lộ ai đang giữ ghế.
// Có đăng nhập thì đánh dấu thêm ghế do chính khách đó giữ (isMine) kèm hạn giữ để frontend đếm ngược
// (F5 trang vẫn biết ghế nào là của mình, còn bao lâu).
export async function getSeatMap(showtimeId: number, userId: number | null) {
  await findShowtimeOrThrow(showtimeId);
  await releaseExpiredLocks(showtimeId);

  const tickets = await prisma.ticket.findMany({
    where: { showtimeId, seat: { isRemoved: false } },
    select: { status: true, bookingId: true, lockedByUserId: true, lockedUntil: true, seat: { select: seatSelect } },
    orderBy: ticketOrderBy,
  });

  return tickets.map((ticket) => {
    // Ghế đã nằm trong đơn chờ thanh toán thì không chọn lại được ở sơ đồ ghế nữa
    const isMine =
      userId !== null && ticket.status === 'locked' && ticket.lockedByUserId === userId && ticket.bookingId === null;
    return {
      ...ticket.seat,
      status: ticket.status,
      isMine,
      lockedUntil: isMine ? ticket.lockedUntil : null,
      holdMsLeft: isMine ? getHoldMsLeft(ticket.lockedUntil) : null,
    };
  });
}

// Khách: giữ ghế trong SEAT_LOCK_MINUTES phút (tính từ lần giữ ghế đầu tiên).
// Gửi danh sách rỗng = nhả hết ghế đang giữ ở suất này.
export async function lockSeats(userId: number, showtimeId: number, input: LockSeatsInput) {
  // Loại id ghế trùng, tránh đếm sai số vé giữ được ở bước kiểm tra cuối
  const seatIds = [...new Set(input.seatIds)];

  const showtime = await findShowtimeOrThrow(showtimeId);

  // Ngừng giữ ghế trước giờ chiếu ONLINE_SALES_CUTOFF_MINUTES phút.
  // So trực tiếp với giờ bắt đầu, không dựa vào status của suất chiếu.
  const startAt = getShowtimeStartAt(showtime.showDate, showtime.startTime);
  if (Date.now() >= startAt.getTime() - ONLINE_SALES_CUTOFF_MINUTES * MS_PER_MINUTE) {
    throw new AppError(`Suất chiếu đã ngừng bán vé trực tuyến (ngừng trước giờ chiếu ${ONLINE_SALES_CUTOFF_MINUTES} phút)`, 400);
  }

  // Mỗi ghế của phòng đã có sẵn 1 vé khi tạo suất chiếu,
  // thiếu vé nghĩa là có ghế không thuộc phòng chiếu của suất này hoặc admin vừa xóa
  const validTicketCount = await prisma.ticket.count({
    where: { showtimeId, seatId: { in: seatIds }, seat: { isRemoved: false } },
  });
  if (validTicketCount !== seatIds.length) {
    throw new AppError('Có ghế không còn trong phòng chiếu này, vui lòng tải lại trang', 400);
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Không khóa thì 2 yêu cầu cùng lúc sẽ cùng thấy "chưa giữ suất nào" và giữ được cả 2 suất
      await lockUser(tx, userId);
      const now = new Date();

      // Đang có đơn chờ thanh toán: phải trả tiền hoặc hủy đơn đó trước
      const pendingBooking = await tx.booking.findFirst({
        where: { userId, status: 'pending', expiresAt: { gt: now } },
        select: { id: true },
      });
      if (pendingBooking) {
        throw new AppError(PENDING_BOOKING_MESSAGE, 409);
      }

      // Mỗi khách chỉ được giữ ghế ở 1 suất chiếu tại 1 thời điểm
      const holdInOtherShowtime = await tx.ticket.findFirst({
        where: {
          lockedByUserId: userId,
          status: 'locked',
          lockedUntil: { gt: now },
          showtimeId: { not: showtimeId },
        },
        select: { id: true },
      });
      if (holdInOtherShowtime) {
        throw new AppError('Bạn đang giữ ghế ở một suất chiếu khác, vui lòng hoàn tất thanh toán trước khi chọn suất chiếu mới', 409);
      }

      // Các ghế khách đang giữ ở suất này (nếu có) sẽ được nhả trước khi giữ ghế mới.
      // Lấy kèm hạn giữ để ghế mới dùng chung hạn giữ cũ.
      const myOldTickets = await tx.ticket.findMany({
        where: { showtimeId, lockedByUserId: userId, status: 'locked' },
        select: { id: true, lockedUntil: true },
      });

      // Thời hạn giữ ghế tính từ lần giữ đầu tiên: chọn thêm hay bỏ bớt ghế không làm đồng hồ quay lại 5 phút
      // (tránh bấm liên tục để giữ ghế mãi). Chưa giữ ghế nào còn hạn thì tính 5 phút từ bây giờ.
      const currentDeadline = myOldTickets.find((t) => t.lockedUntil && t.lockedUntil > now)?.lockedUntil;
      const lockedUntil = currentDeadline ?? new Date(now.getTime() + SEAT_LOCK_MINUTES * MS_PER_MINUTE);

      // 1. Nhả các ghế cũ của chính khách ở suất này (đổi ý chọn ghế khác).
      //    Cập nhật theo id để database chỉ khóa đúng các dòng vé đó.
      if (myOldTickets.length > 0) {
        await tx.ticket.updateMany({
          where: { id: { in: myOldTickets.map((t) => t.id) }, lockedByUserId: userId, status: 'locked' },
          data: RELEASED_TICKET,
        });
      }

      // 2. Giữ ghế bằng 1 câu UPDATE có điều kiện: chỉ đổi những vé còn trống
      //    hoặc đang bị giữ nhưng đã hết hạn.
      //    Khi 2 người tranh cùng 1 ghế, PostgreSQL khóa dòng vé cho người đến trước;
      //    người đến sau phải chờ người trước commit, rồi đọc lại dữ liệu mới nhất,
      //    thấy vé đã bị giữ nên không khớp điều kiện và không đổi được vé đó.
      const { count } = await tx.ticket.updateMany({
        where: {
          showtimeId,
          seatId: { in: seatIds },
          OR: [{ status: 'available' }, { status: 'locked', lockedUntil: { lte: now } }],
        },
        data: {
          status: 'locked',
          lockedByUserId: userId,
          lockedUntil,
          // Ghế có thể còn dính đơn chờ thanh toán đã hết hạn của người trước
          bookingId: null,
          priceAtBooking: null,
        },
      });

      // 3. Thiếu vé nghĩa là có ghế đã thuộc về người khác:
      //    hủy toàn bộ (rollback), kể cả bước nhả ghế cũ ở trên
      if (count !== seatIds.length) {
        throw new AppError(SEATS_TAKEN_MESSAGE, 409);
      }
    });
  } catch (err) {
    if (isWriteConflict(err)) {
      throw new AppError(SEATS_TAKEN_MESSAGE, 409);
    }
    throw err;
  }

  return getMyHold(userId, showtimeId);
}

// Tạo đơn từ các ghế khách đang giữ (còn hạn), tất cả trong 1 transaction.
// - confirmed: thanh toán mô phỏng, vé được đặt luôn
// - pending: chờ VNPay báo kết quả, ghế vẫn ở trạng thái giữ nhưng gắn với đơn và có hạn mới
// Trả về id đơn, hoặc null nếu khách không còn giữ ghế nào.
async function bookHeldTickets(
  userId: number,
  { showtimeId, foods }: CreateBookingInput,
  status: 'pending' | 'confirmed',
): Promise<number | null> {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const now = new Date();
    const expiresAt =
      status === 'pending' ? new Date(now.getTime() + (PAYMENT_MINUTES + PAYMENT_GRACE_MINUTES) * MS_PER_MINUTE) : null;

    // Chỉ lấy ghế do chính khách này giữ và còn hạn, nên không thể thanh toán ghế của người khác
    const heldTickets = await tx.ticket.findMany({
      where: { showtimeId, lockedByUserId: userId, status: 'locked', lockedUntil: { gt: now }, bookingId: null },
      select: { id: true, seat: { select: seatSelect } },
      orderBy: ticketOrderBy,
    });
    if (heldTickets.length === 0) {
      return null;
    }

    // Chốt giá theo loại ghế tại thời điểm thanh toán.
    // Gom vé theo loại ghế để mỗi loại chỉ cần 1 câu UPDATE.
    let totalAmount = new Prisma.Decimal(0);
    const ticketsBySeatType = new Map<number, { price: Prisma.Decimal; ticketIds: number[] }>();
    for (const ticket of heldTickets) {
      const { id: seatTypeId, price } = ticket.seat.seatType;
      totalAmount = totalAmount.plus(price);
      const group = ticketsBySeatType.get(seatTypeId);
      if (group) {
        group.ticketIds.push(ticket.id);
      } else {
        ticketsBySeatType.set(seatTypeId, { price, ticketIds: [ticket.id] });
      }
    }

    // Bắp nước mua kèm: lấy giá từ database, không tin giá phía khách gửi lên
    const foodItems = await tx.food.findMany({
      where: { id: { in: foods.map((item) => item.foodId) }, status: 'active' },
      select: { id: true, price: true },
    });
    if (foodItems.length !== foods.length) {
      throw new AppError('Có món vừa ngừng bán, vui lòng tải lại trang và chọn lại', 409);
    }
    const priceByFood = new Map(foodItems.map((food) => [food.id, food.price]));
    const bookingFoods = foods.map(({ foodId, quantity }) => ({ foodId, quantity, priceAtBooking: priceByFood.get(foodId)! }));
    const foodAmount = bookingFoods.reduce((sum, item) => sum.plus(item.priceAtBooking.times(item.quantity)), new Prisma.Decimal(0));

    const seats: BookedSeat[] = heldTickets.map(({ id, seat: { seatType, ...seat } }) => ({
      id,
      priceAtBooking: seatType.price.toString(),
      seat: { ...seat, seatType: { id: seatType.id, name: seatType.name } },
    }));

    const booking = await tx.booking.create({
      data: {
        bookingCode: generateBookingCode(),
        userId,
        showtimeId,
        totalAmount: totalAmount.plus(foodAmount),
        foodAmount,
        status,
        expiresAt,
        seats,
        foods: { createMany: { data: bookingFoods } },
      },
      select: { id: true },
    });

    // Gắn vé vào đơn, vẫn kèm điều kiện "khách này còn đang giữ và còn hạn":
    // nếu hết hạn giữ đúng lúc thanh toán thì không bán trùng ghế cho người khác
    let bookedCount = 0;
    for (const { price, ticketIds } of ticketsBySeatType.values()) {
      const { count } = await tx.ticket.updateMany({
        where: { id: { in: ticketIds }, lockedByUserId: userId, status: 'locked', lockedUntil: { gt: now }, bookingId: null },
        data: {
          bookingId: booking.id,
          priceAtBooking: price,
          ...(status === 'confirmed'
            ? { status: 'booked', lockedByUserId: null, lockedUntil: null }
            : { lockedUntil: expiresAt }),
        },
      });
      bookedCount += count;
    }

    // Có vé không chuyển được: hủy toàn bộ, kể cả đơn vừa tạo (rollback)
    if (bookedCount !== heldTickets.length) {
      throw new HoldLostError();
    }
    return booking.id;
  });
}

// Khách: đặt các ghế đang giữ ở 1 suất chiếu. status: xem bookHeldTickets.
// Không kiểm tra mốc ngừng bán: ghế còn trong thời gian giữ là được thanh toán.
export async function createBooking(userId: number, input: CreateBookingInput, status: 'pending' | 'confirmed' = 'confirmed') {
  const { showtimeId } = input;
  await findShowtimeOrThrow(showtimeId);

  let bookingId: number | null = null;
  for (let attempt = 1; attempt <= MAX_BOOKING_CODE_ATTEMPTS; attempt++) {
    try {
      bookingId = await bookHeldTickets(userId, input, status);
      break;
    } catch (err) {
      // Trùng mã đặt vé: toàn bộ đã được hủy (rollback), sinh mã mới và làm lại
      if (isDuplicateBookingCode(err) && attempt < MAX_BOOKING_CODE_ATTEMPTS) {
        continue;
      }
      // Mất quyền giữ ghế giữa chừng, hoặc 2 lần bấm thanh toán chạy song song
      if (err instanceof HoldLostError || isWriteConflict(err)) {
        bookingId = null;
        break;
      }
      throw err;
    }
  }

  if (bookingId === null) {
    throw await getMissingHoldError(userId, showtimeId);
  }

  return findBookingDetail(bookingId);
}

// Khách: hủy đơn chưa thanh toán, nhả ghế ngay cho người khác
export async function cancelBooking(userId: number, id: number) {
  await prisma.$transaction(async (tx) => {
    // Đổi trạng thái có điều kiện: VNPay báo thành công đúng lúc này thì một bên phải chờ bên kia
    const { count } = await tx.booking.updateMany({ where: { id, userId, status: 'pending' }, data: { status: 'cancelled' } });
    if (count === 0) {
      throw new AppError('Đơn này không còn ở trạng thái chờ thanh toán, vui lòng tải lại trang', 409);
    }
    await tx.ticket.updateMany({ where: { bookingId: id, status: 'locked' }, data: RELEASED_TICKET });
  });
  return findBookingDetail(id);
}

// Khách: lịch sử đặt vé của chính mình, mới nhất trước
export async function getMyBookings(userId: number) {
  await expirePendingBookings({ userId });
  const bookings = await prisma.booking.findMany({
    where: { userId },
    include: bookingInclude,
    orderBy: { createdAt: 'desc' },
  });
  return bookings.map(formatBooking);
}

// Chi tiết 1 đơn (vé điện tử): chủ đơn hoặc admin mới xem được.
// Người khác nhận 404 thay vì 403 để không lộ việc đơn đó có tồn tại.
export async function getBookingById(id: number, user: JwtPayload) {
  await expirePendingBookings({ id });
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: bookingInclude,
  });
  if (!booking || (user.role !== 'admin' && booking.userId !== user.userId)) {
    throw new AppError('Không tìm thấy đơn đặt vé', 404);
  }
  return formatBooking(booking);
}

// Admin: đơn đặt vé theo từng trang, kèm người đặt.
// Tổng số đơn và doanh thu tính trên mọi đơn khớp bộ lọc, không chỉ trang đang xem.
export async function getAllBookings({ page, pageSize, search, status }: BookingListQuery) {
  await expirePendingBookings({});
  // % và _ là ký tự đại diện trong LIKE, thêm \ để tìm đúng ký tự người dùng gõ
  const contains = { contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
  const where: Prisma.BookingWhereInput = {
    // Lọc "chờ hoàn tiền": kể cả đơn hết hạn hoặc trả 2 lần mà VNPay đã thu tiền
    ...(status === 'refund_pending'
      ? { AND: { OR: [{ status }, { payments: { some: { status: 'refund_required' } } }] } }
      : status && { status }),
    ...(search && {
      OR: [{ bookingCode: contains }, { user: { email: contains } }, { showtime: { movie: { title: contains } } }],
    }),
  };

  const [bookings, total, revenue] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: adminBookingInclude,
      // Thêm id để đơn tạo cùng lúc không bị lặp hoặc sót khi chuyển trang
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.booking.count({ where }),
    // AND: đang lọc đơn chờ thanh toán thì doanh thu là 0
    prisma.booking.aggregate({ where: { AND: [where, { status: 'confirmed' }] }, _sum: { totalAmount: true } }),
  ]);

  return { items: bookings.map(formatBooking), total, totalRevenue: revenue._sum.totalAmount ?? '0' };
}
