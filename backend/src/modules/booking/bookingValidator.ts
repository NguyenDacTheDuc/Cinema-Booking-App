import { z } from 'zod';
import { MAX_FOOD_QUANTITY, MAX_SEATS_PER_BOOKING } from '../../config/constants';

// Gửi danh sách rỗng [] = bỏ chọn hết, nhả toàn bộ ghế đang giữ ở suất này
export const lockSeatsSchema = z.object({
  seatIds: z
    .array(z.int('Id ghế phải là số nguyên').positive('Id ghế không hợp lệ'), 'Danh sách ghế không hợp lệ')
    .max(MAX_SEATS_PER_BOOKING, `Mỗi lần đặt chỉ được chọn tối đa ${MAX_SEATS_PER_BOOKING} ghế`),
});

export const createBookingSchema = z.object({
  showtimeId: z.int('Id suất chiếu phải là số nguyên').positive('Id suất chiếu không hợp lệ'),
  // Bắp nước mua kèm, không mua thì bỏ trống
  foods: z
    .array(
      z.object({
        foodId: z.int('Id món phải là số nguyên').positive('Id món không hợp lệ'),
        quantity: z
          .int('Số lượng món phải là số nguyên')
          .min(1, 'Số lượng món phải từ 1 trở lên')
          .max(MAX_FOOD_QUANTITY, `Mỗi món chỉ được mua tối đa ${MAX_FOOD_QUANTITY} phần`),
      }),
      'Danh sách món không hợp lệ',
    )
    .max(100, 'Danh sách món quá dài')
    .refine((items) => new Set(items.map((item) => item.foodId)).size === items.length, 'Danh sách món bị trùng')
    .default([]),
  // demo: khách chọn thanh toán mô phỏng, có vé ngay. Bỏ trống thì dùng VNPay nếu đã cấu hình
  method: z.enum(['vnpay', 'demo'], 'Phương thức thanh toán không hợp lệ').optional(),
});

// Admin xem danh sách đơn: GET /bookings?page=1&pageSize=10&search=...&status=confirmed
export const bookingListQuerySchema = z.object({
  page: z.coerce.number('Số trang không hợp lệ').int('Số trang không hợp lệ').min(1, 'Số trang không hợp lệ').max(100000, 'Số trang không hợp lệ').default(1),
  pageSize: z.coerce.number('Số đơn mỗi trang không hợp lệ').int('Số đơn mỗi trang không hợp lệ').min(1, 'Số đơn mỗi trang không hợp lệ').max(50, 'Mỗi trang tối đa 50 đơn').default(10),
  search: z.string('Từ khóa không hợp lệ').trim().max(200, 'Từ khóa quá dài').default(''),
  status: z.enum(['pending', 'confirmed', 'expired', 'cancelled', 'refund_pending', 'refunded'], 'Trạng thái không hợp lệ').optional(),
});

// Admin hoàn tiền: qua API của VNPay, hoặc đã tự chuyển tiền cho khách
export const refundSchema = z.object({
  method: z.enum(['vnpay', 'manual'], 'Cách hoàn tiền không hợp lệ'),
});

// Mã đặt vé khi soát vé: "CB" + 8 ký tự, gõ chữ thường cũng được
export const bookingCodeSchema = z.string().trim().toUpperCase().regex(/^CB[A-Z0-9]{8}$/);

export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;
export type RefundInput = z.infer<typeof refundSchema>;
export type LockSeatsInput = z.infer<typeof lockSeatsSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
