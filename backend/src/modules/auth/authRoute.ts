import { Router } from 'express';
import * as authController from './authController';
import { authenticate } from '../../middlewares/authenticate';
import { googleLinkRateLimit, loginRateLimit } from '../../middlewares/loginRateLimit';
import { passwordResetRateLimit, registerRateLimit, resendCodeRateLimit } from '../../middlewares/emailRateLimit';
import { validate } from '../../middlewares/validate';
import {
  registerSchema,
  resendCodeSchema,
  verifyRegistrationSchema,
  loginSchema,
  googleLoginSchema,
  googleRegisterSchema,
  googleLinkSchema,
  passwordResetSchema,
  passwordResetResendSchema,
  passwordResetVerifySchema,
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
router.post('/password-reset', validate(passwordResetSchema), passwordResetRateLimit, authController.startPasswordReset);
router.post('/password-reset/resend', validate(passwordResetResendSchema), resendCodeRateLimit, authController.resendResetCode);
router.post('/password-reset/verify', validate(passwordResetVerifySchema), authController.finishPasswordReset);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.getMe);
router.put('/me', authenticate, validate(updateProfileSchema), authController.updateMe);
router.put('/password', authenticate, validate(passwordChangeSchema), authController.changePassword);

export default router;
