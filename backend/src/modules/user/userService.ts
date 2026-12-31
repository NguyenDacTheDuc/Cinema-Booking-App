import prisma from '../../config/prisma';
import { AppError } from '../../utils/appError';
import { UpdateUserStatusInput } from './userValidator';

// Admin: danh sách tài khoản khách hàng.
// Tài khoản admin được ẩn khỏi danh sách, và không bao giờ trả các trường nội bộ dưới đây.
// Bỏ cả ảnh đại diện vì bảng không hiện, mà ảnh của mọi khách cộng lại rất nặng.
const HIDDEN_FIELDS = { avatar: true, passwordHash: true, googleId: true, tokenVersion: true } as const;

export async function getAllUsers() {
  return prisma.user.findMany({
    where: { role: 'customer' },
    omit: HIDDEN_FIELDS,
    orderBy: { id: 'asc' },
  });
}

// Admin: khóa/mở tài khoản khách hàng
export async function updateUser(id: number, input: UpdateUserStatusInput) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { role: true },
  });

  if (!user) {
    throw new AppError('Không tìm thấy người dùng', 404);
  }

  // Giao diện đã ẩn admin khỏi danh sách, nhưng backend vẫn phải chặn
  // vì API có thể bị gọi thẳng (Postman, lỗi frontend gửi nhầm id).
  // Tránh trường hợp khóa nhầm admin khiến không ai vào được trang quản trị.
  if (user.role === 'admin') {
    throw new AppError('Không thể thay đổi trạng thái tài khoản admin', 403);
  }

  return prisma.user.update({
    where: { id },
    data: { status: input.status },
    omit: HIDDEN_FIELDS,
  });
}
