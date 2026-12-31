import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { AppError } from '../../utils/appError';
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

// Admin: đổi loại ghế (thường, VIP, đôi...)
export async function updateSeat(id: number, input: UpdateSeatInput) {
  try {
    return await prisma.seat.update({
      where: { id },
      data: { seatTypeId: input.seatTypeId },
      include: seatInclude,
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

// Admin: xóa 1 ghế. Ghế đã từng có người đặt (kể cả suất đã chiếu xong) thì không bao giờ xóa được,
// vì vé cũ của khách còn cần thông tin ghế. Ghế đang có người giữ thì phải chờ.
export async function deleteSeat(id: number) {
  try {
    await prisma.$transaction(async (tx) => {
      // Mỗi suất chiếu sinh sẵn 1 vé cho từng ghế, nên xóa các vé còn trống (hoặc hết hạn giữ) trước.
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

      await tx.seat.delete({ where: { id } });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        throw new AppError('Không tìm thấy ghế', 404);
      }
      // P2003: suất chiếu mới vừa được tạo xen vào; P2034: xung đột ghi với khách đang giữ ghế
      if (err.code === 'P2003' || err.code === 'P2034') {
        throw new AppError('Ghế đang được sử dụng, thử lại sau', 409);
      }
    }
    throw err;
  }
}
