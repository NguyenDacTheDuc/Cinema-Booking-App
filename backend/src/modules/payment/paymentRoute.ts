import { Router } from 'express';
import * as paymentController from './paymentController';
import { authenticate } from '../../middlewares/authenticate';

const router = Router();

router.get('/payments/config', paymentController.getConfig);
router.post('/bookings/:id/pay', authenticate, paymentController.createPayment);
// Không cần đăng nhập: xác thực bằng chữ ký của VNPay
router.get('/payments/vnpay/ipn', paymentController.vnpayIpn);
router.get('/payments/vnpay/return', paymentController.vnpayReturn);

export default router;
