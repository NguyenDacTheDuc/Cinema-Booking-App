import { z } from 'zod';

export const createFoodSchema = z.object({
  name: z.string('Tên món không hợp lệ').trim().min(1, 'Tên món không được bỏ trống').max(100, 'Tên món tối đa 100 ký tự'),
  category: z.enum(['combo', 'popcorn', 'drink', 'snack', 'meal'], 'Nhóm món không hợp lệ'),
  price: z.number('Giá món phải là số').positive('Giá món phải lớn hơn 0').max(10_000_000, 'Giá món tối đa 10.000.000 ₫'),
  // Rỗng là không có mô tả, không có ảnh
  description: z.string('Mô tả không hợp lệ').trim().max(300, 'Mô tả tối đa 300 ký tự').optional(),
  imageUrl: z
    .string('Link ảnh không hợp lệ')
    .trim()
    .max(500, 'Link ảnh quá dài')
    .regex(/^(https?:\/\/\S+)?$/, 'Link ảnh phải bắt đầu bằng http:// hoặc https://')
    .optional(),
  status: z.enum(['active', 'inactive'], 'Trạng thái không hợp lệ').optional(),
});

export const updateFoodSchema = createFoodSchema.partial();

export type CreateFoodInput = z.infer<typeof createFoodSchema>;
export type UpdateFoodInput = z.infer<typeof updateFoodSchema>;
