import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import { AppError } from '../../utils/appError';
import { CreateFoodInput, UpdateFoodInput } from './foodValidator';

// Sắp theo nhóm (đúng thứ tự khai báo trong enum FoodCategory) rồi theo thứ tự thêm vào
const foodOrderBy = [{ category: 'asc' }, { id: 'asc' }] satisfies Prisma.FoodOrderByWithRelationInput[];

// Khách hàng: các món đang bán
export async function getActiveFoods() {
  return prisma.food.findMany({ where: { status: 'active' }, orderBy: foodOrderBy });
}

// Admin: tất cả món, kể cả ngừng bán
export async function getAllFoods() {
  return prisma.food.findMany({ orderBy: foodOrderBy });
}

export async function createFood(input: CreateFoodInput) {
  try {
    return await prisma.food.create({
      data: {
        name: input.name,
        category: input.category,
        price: input.price,
        description: input.description || null,
        imageUrl: input.imageUrl || null,
        status: input.status ?? 'active',
      },
    });
  } catch (err) {
    // P2002: trùng tên (cột name có @unique)
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Tên món đã tồn tại', 409);
    }
    throw err;
  }
}

export async function updateFood(id: number, input: UpdateFoodInput) {
  // Chỉ cập nhật những trường thực sự được gửi lên
  // (bắt buộc vì tsconfig bật exactOptionalPropertyTypes)
  const data: Prisma.FoodUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.category !== undefined) data.category = input.category;
  if (input.price !== undefined) data.price = input.price;
  if (input.description !== undefined) data.description = input.description || null;
  if (input.imageUrl !== undefined) data.imageUrl = input.imageUrl || null;
  if (input.status !== undefined) data.status = input.status;

  try {
    return await prisma.food.update({ where: { id }, data });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        throw new AppError('Không tìm thấy món', 404);
      }
      if (err.code === 'P2002') {
        throw new AppError('Tên món đã tồn tại', 409);
      }
    }
    throw err;
  }
}

export async function deleteFood(id: number) {
  try {
    await prisma.food.delete({ where: { id } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        throw new AppError('Không tìm thấy món', 404);
      }
      // P2003: món đã có trong đơn cũ, xóa đi thì đơn đó mất thông tin
      if (err.code === 'P2003') {
        throw new AppError('Món này đã có người mua nên không xóa được, hãy chuyển sang ngừng bán', 409);
      }
    }
    throw err;
  }
}
