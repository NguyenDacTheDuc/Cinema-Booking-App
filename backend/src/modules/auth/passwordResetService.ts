import bcrypt from 'bcrypt';
import prisma from '../../config/prisma';
import { CODE_KEEP_HOURS } from '../../config/constants';
import { AppError } from '../../utils/appError';
import { sendVerificationCode } from '../../utils/email';
import {
  codeAttemptUpdate,
  codeResendUpdate,
  codeUsedUpError,
  createCode,
  hoursAgo,
  isCodeCorrect,
  resendRefusedError,
  wrongCodeError,
} from '../../utils/verificationCode';
import { SALT_ROUNDS } from './authService';
import { PasswordResetInput, PasswordResetResendInput, PasswordResetVerifyInput } from './authValidator';

function expiredError() {
  return new AppError('Yêu cầu khôi phục mật khẩu đã hết hạn, vui lòng thực hiện lại từ đầu', 404);
}

// Bước 1: gửi mã tới email. Mật khẩu cũ vẫn dùng được cho tới khi nhập đúng mã
export async function startPasswordReset(input: PasswordResetInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) {
    throw new AppError('Email này chưa được đăng ký', 404);
  }
  if (user.status !== 'active') {
    throw new AppError('Tài khoản đã bị khóa', 403);
  }
  if (!user.passwordHash) {
    // Frontend dựa vào mã 409 để hiện nút Google
    throw new AppError('Tài khoản này đăng nhập bằng Google nên không có mật khẩu. Vui lòng bấm nút Google để đăng nhập', 409);
  }

  // Dọn các yêu cầu bỏ dở
  await prisma.passwordReset.deleteMany({ where: { createdAt: { lt: hoursAgo(CODE_KEEP_HOURS) } } });

  const { code, data } = createCode();
  const reset = await prisma.passwordReset.create({ data: { userId: user.id, ...data } });
  await sendVerificationCode(user.email, code, 'reset');

  return { resetId: reset.id, email: user.email };
}

export async function resendResetCode(input: PasswordResetResendInput) {
  const { code, data } = createCode();
  const { count } = await prisma.passwordReset.updateMany(codeResendUpdate(input.resetId, data));
  const reset = await prisma.passwordReset.findUnique({ where: { id: input.resetId }, include: { user: true } });
  if (!reset) {
    throw expiredError();
  }
  if (count === 0) {
    throw resendRefusedError(reset.sendCount);
  }

  await sendVerificationCode(reset.user.email, code, 'reset');
  return { message: 'Đã gửi lại mã' };
}

// Bước 2: đúng mã thì đổi mật khẩu và đăng xuất mọi thiết bị
export async function finishPasswordReset(input: PasswordResetVerifyInput) {
  const { count } = await prisma.passwordReset.updateMany(codeAttemptUpdate(input.resetId));
  const reset = await prisma.passwordReset.findUnique({ where: { id: input.resetId }, include: { user: true } });
  if (!reset) {
    throw expiredError();
  }
  if (count === 0) {
    throw codeUsedUpError();
  }
  if (!isCodeCorrect(input.code, reset.codeHash)) {
    throw wrongCodeError();
  }
  if (reset.user.status !== 'active') {
    throw new AppError('Tài khoản đã bị khóa', 403);
  }

  const passwordHash = await bcrypt.hash(input.newPassword, SALT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    // Xóa trước để mỗi mã chỉ dùng được một lần, kể cả khi gửi nhiều request cùng lúc
    const deleted = await tx.passwordReset.deleteMany({ where: { id: reset.id } });
    if (deleted.count === 0) {
      throw expiredError();
    }
    await tx.passwordReset.deleteMany({ where: { userId: reset.userId } });
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash, tokenVersion: { increment: 1 } } });
  });

  return { email: reset.user.email };
}
