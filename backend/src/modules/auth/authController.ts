import { Request, Response } from 'express';
import * as authService from './authService';
import * as passwordResetService from './passwordResetService';
import * as registrationService from './registrationService';
import { clearFailedLogins } from '../../middlewares/loginRateLimit';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/appError';

export async function register(req: Request, res: Response) {
  const result = await registrationService.startRegistration(req.body);
  sendSuccess(res, result);
}

export async function resendCode(req: Request, res: Response) {
  const result = await registrationService.resendCode(req.body);
  sendSuccess(res, result);
}

export async function verifyRegistration(req: Request, res: Response) {
  const result = await registrationService.verifyRegistration(req.body);
  sendSuccess(res, result, 201);
}

export async function login(req: Request, res: Response) {
  const result = await authService.login(req.body);
  sendSuccess(res, result);
}

export async function googleLogin(req: Request, res: Response) {
  const result = await authService.googleLogin(req.body);
  sendSuccess(res, result);
}

export async function googleRegister(req: Request, res: Response) {
  const result = await authService.googleRegister(req.body);
  sendSuccess(res, result, 201);
}

export async function googleLink(req: Request, res: Response) {
  const result = await authService.googleLink(req.body);
  sendSuccess(res, result);
}

export async function startPasswordReset(req: Request, res: Response) {
  const result = await passwordResetService.startPasswordReset(req.body);
  sendSuccess(res, result);
}

export async function resendResetCode(req: Request, res: Response) {
  const result = await passwordResetService.resendResetCode(req.body);
  sendSuccess(res, result);
}

export async function finishPasswordReset(req: Request, res: Response) {
  const { email } = await passwordResetService.finishPasswordReset(req.body);
  clearFailedLogins(req, email);
  sendSuccess(res, { message: 'Đổi mật khẩu thành công' });
}

export async function logout(_req: Request, res: Response) {
  // MVP: không lưu danh sách token bị thu hồi ở server,
  // Frontend tự xóa token khi đăng xuất
  sendSuccess(res, { message: 'Đăng xuất thành công' });
}

export async function getMe(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError('Vui lòng đăng nhập để tiếp tục', 401);
  }
  const user = await authService.getProfile(req.user.userId);
  sendSuccess(res, user);
}

export async function updateMe(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError('Vui lòng đăng nhập để tiếp tục', 401);
  }
  const user = await authService.updateProfile(req.user.userId, req.body);
  sendSuccess(res, user);
}

export async function changePassword(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError('Vui lòng đăng nhập để tiếp tục', 401);
  }
  const result = await authService.changePassword(req.user.userId, req.body);
  sendSuccess(res, result);
}
