import { Router } from 'express';
import * as authController from './authController';
import { authenticate } from '../../middlewares/authenticate';
import { googleLinkRateLimit, loginRateLimit } from '../../middlewares/loginRateLimit';
import { registerRateLimit, resendCodeRateLimit } from '../../middlewares/registerRateLimit';
import { validate } from '../../middlewares/validate';
import {
  registerSchema,
  resendCodeSchema,
  verifyRegistrationSchema,
  loginSchema,
  googleLoginSchema,
  googleRegisterSchema,
  googleLinkSchema,
  updateProfileSchema,
  passwordChangeSchema,
} from './authValidator';

const router = Router();

router.post('/register', validate(registerSchema), registerRateLimit, authController.register);
router.post('/register/resend', validate(resendCodeSchema), resendCodeRateLimit, authController.resendCode);
router.post('/register/verify', validate(verifyRegistrationSchema), authController.verifyRegistration);
router.post('/login', validate(loginSchema), loginRateLimit, authController.login);
router.post('/google', validate(googleLoginSchema), authController.googleLogin);
router.post('/google/register', validate(googleRegisterSchema), authController.googleRegister);
router.post('/google/link', validate(googleLinkSchema), googleLinkRateLimit, authController.googleLink);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.getMe);
router.put('/me', authenticate, validate(updateProfileSchema), authController.updateMe);
router.put('/password', authenticate, validate(passwordChangeSchema), authController.changePassword);

export default router;
