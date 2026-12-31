import { Router } from 'express';
import * as bookingController from './bookingController';
import { authenticate } from '../../middlewares/authenticate';
import { validate } from '../../middlewares/validate';
import { createBookingSchema, lockSeatsSchema, refundSchema } from './bookingValidator';
import { requireAdmin } from '../../middlewares/authorization';
import { optionalAuthenticate } from '../../middlewares/optionalAuthenticate';

const router = Router();

router.get('/showtimes/:showtimeId/seats', optionalAuthenticate, bookingController.getSeatMap);
router.post('/showtimes/:showtimeId/seats/lock', authenticate, validate(lockSeatsSchema), bookingController.lockSeats);
router.post('/bookings', authenticate, validate(createBookingSchema), bookingController.createBooking);
router.get('/bookings/me', authenticate, bookingController.getMyBookings);
// 2 đường riêng: đơn vừa được trả tiền xong thì nút "Hủy đơn" chưa thanh toán không hủy nhầm vé
router.post('/bookings/:id/cancel', authenticate, bookingController.cancelBooking);
router.post('/bookings/:id/cancel-paid', authenticate, bookingController.cancelPaidBooking);
router.post('/bookings/:id/refund', authenticate, requireAdmin, validate(refundSchema), bookingController.refundBooking);
router.get('/bookings/:id', authenticate, bookingController.getBookingById);
router.get('/bookings', authenticate, requireAdmin, bookingController.getAllBookings);

// Soát vé khi khách vào rạp: GET để xem vé, POST để xác nhận cho vào
router.get('/check-in/:code', authenticate, requireAdmin, bookingController.getCheckIn);
router.post('/check-in/:code', authenticate, requireAdmin, bookingController.confirmCheckIn);

export default router;
