import { z } from 'zod';
import { MAX_SEATS_PER_BOOKING } from '../../config/constants';

// Gửi danh sách rỗng [] = bỏ chọn hết, nhả toàn bộ ghế đang giữ ở suất này
export const lockSeatsSchema = z.object({
  seatIds: z
    .array(z.int('Id ghế phải là số nguyên').positive('Id ghế không hợp lệ'), 'Danh sách ghế không hợp lệ')
    .max(MAX_SEATS_PER_BOOKING, `Mỗi lần đặt chỉ được chọn tối đa ${MAX_SEATS_PER_BOOKING} ghế`),
});

export const createBookingSchema = z.object({
  showtimeId: z.int('Id suất chiếu phải là số nguyên').positive('Id suất chiếu không hợp lệ'),
});

// Admin xem danh sách đơn: GET /bookings?page=1&pageSize=10&search=...&status=confirmed
export const bookingListQuerySchema = z.object({
  page: z.coerce.number('Số trang không hợp lệ').int('Số trang không hợp lệ').min(1, 'Số trang không hợp lệ').max(100000, 'Số trang không hợp lệ').default(1),
  pageSize: z.coerce.number('Số đơn mỗi trang không hợp lệ').int('Số đơn mỗi trang không hợp lệ').min(1, 'Số đơn mỗi trang không hợp lệ').max(50, 'Mỗi trang tối đa 50 đơn').default(10),
  search: z.string('Từ khóa không hợp lệ').trim().max(200, 'Từ khóa quá dài').default(''),
  status: z.enum(['pending', 'confirmed'], 'Trạng thái không hợp lệ').optional(),
});

export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;
export type LockSeatsInput = z.infer<typeof lockSeatsSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
