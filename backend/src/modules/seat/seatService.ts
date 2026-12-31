import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { DEFAULT_SEAT_TYPE_ID } from '../../config/constants';
import { AppError } from '../../utils/appError';
import { getTodayDate } from '../../utils/getTodayDate';
import { UpdateSeatInput } from './seatValidator';

// Kèm thông tin loại ghế (id, tên, giá) mỗi khi trả ghế về
const seatInclude = {
  seatType: { select: { id: true, name: true, price: true } },
} satisfies Prisma.SeatInclude;

// Admin: sơ đồ ghế của 1 phòng, sắp theo hàng (A, B, C...) rồi theo số ghế
export async function getSeatsByRoom(roomId: number) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { id: true },
  });
  if (!room) {
    throw new AppError('Không tìm thấy phòng', 404);
  }

  return prisma.seat.findMany({
    where: { roomId },
    include: seatInclude,
    orderBy: [{ rowLabel: 'asc' }, { columnNumber: 'asc' }],
  });
}

// Admin: đổi loại ghế (thường, VIP, đôi...). Ghế đang bị xóa thì được khôi phục thành loại vừa chọn.
export async function updateSeat(id: number, input: UpdateSeatInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.seat.findUnique({ where: { id }, select: { roomId: true, isRemoved: true } });
      const seat = await tx.seat.update({
        where: { id },
        data: { seatTypeId: input.seatTypeId, isRemoved: false },
        include: seatInclude,
      });

      // Vé của ghế đã bị bỏ lúc xóa, tạo lại cho các suất từ hôm nay trở đi để khách đặt được
      if (before?.isRemoved) {
        const showtimes = await tx.showtime.findMany({
          where: { roomId: before.roomId, showDate: { gte: getTodayDate() } },
          select: { id: true },
        });
        await tx.ticket.createMany({
          data: showtimes.map((showtime) => ({ showtimeId: showtime.id, seatId: id })),
          skipDuplicates: true,
        });
      }
      return seat;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      // P2025: không tìm thấy ghế cần sửa
      if (err.code === 'P2025') {
        throw new AppError('Không tìm thấy ghế', 404);
      }
      // P2003: seatTypeId không tồn tại trong bảng SeatType
      if (err.code === 'P2003') {
        throw new AppError('Loại ghế không tồn tại', 400);
      }
    }
    throw err;
  }
}

// Admin: xóa 1 ghế, tức là đánh dấu X: khách không thấy ghế nữa, admin vẫn khôi phục được. Ghế đã từng có người đặt (kể cả suất đã chiếu xong) thì không bao giờ xóa được,
// Ghế đang có người giữ thì phải chờ.
export async function removeSeat(id: number) {
  try {
    return await prisma.$transaction(async (tx) => {
      // Mỗi suất chiếu sinh sẵn 1 vé cho từng ghế, nên bỏ các vé còn trống (hoặc hết hạn giữ) trước.
      // Khách giữ ghế đúng lúc này thì một bên phải chờ bên kia: hoặc vé đã bị giữ nên không xóa,
      // hoặc vé đã mất nên khách không giữ được.
      await tx.ticket.deleteMany({
        where: { seatId: id, OR: [{ status: 'available' }, { status: 'locked', lockedUntil: { lte: new Date() } }] },
      });

      // Còn vé nghĩa là có người đặt hoặc đang giữ: báo lỗi, các vé vừa xóa được khôi phục (rollback)
      const remaining = await tx.ticket.findMany({ where: { seatId: id }, select: { status: true } });
      if (remaining.some((ticket) => ticket.status === 'booked')) {
        throw new AppError('Ghế này đã có người đặt', 409);
      }
      if (remaining.length > 0) {
        throw new AppError('Ghế đang có người giữ, thử lại sau', 409);
      }

      // Đưa về loại mặc định để ghế đã xóa không chặn việc xóa loại ghế khác (VIP...)
      return tx.seat.update({
        where: { id },
        data: { isRemoved: true, seatTypeId: DEFAULT_SEAT_TYPE_ID },
        include: seatInclude,
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        throw new AppError('Không tìm thấy ghế', 404);
      }
      // P2034: xung đột ghi với khách đang giữ ghế
      if (err.code === 'P2034') {
        throw new AppError('Ghế đang được sử dụng, thử lại sau', 409);
      }
    }
    throw err;
  }
}
