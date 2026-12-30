import bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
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
import { createSession, SALT_ROUNDS, toDateOnly } from './authService';
import { RegisterInput, ResendCodeInput, VerifyRegistrationInput } from './authValidator';

// Bước 1: giữ tạm thông tin đăng ký và gửi mã, chưa tạo tài khoản.
// Mỗi lần đăng ký có id riêng và mã riêng: nếu người lạ cũng đăng ký bằng email này thì mã của họ
// không dùng được cho lần đăng ký của chủ email, nên không cài được mật khẩu của họ vào tài khoản.
export async function startRegistration(input: RegisterInput) {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) {
    throw new AppError('Email này đã được đăng ký', 409);
  }

  // Dọn các lần đăng ký bỏ dở
  await prisma.pendingRegistration.deleteMany({ where: { createdAt: { lt: hoursAgo(CODE_KEEP_HOURS) } } });

  const { code, data } = createCode();
  const pending = await prisma.pendingRegistration.create({
    data: {
      email: input.email,
      passwordHash: await bcrypt.hash(input.password, SALT_ROUNDS),
      fullName: input.fullName,
      phone: input.phone,
      dateOfBirth: toDateOnly(input.dateOfBirth),
      ...data,
    },
  });
  await sendVerificationCode(pending.email, code, 'register');

  return { registrationId: pending.id, email: pending.email };
}

export async function resendCode(input: ResendCodeInput) {
  const { code, data } = createCode();
  const { count } = await prisma.pendingRegistration.updateMany(codeResendUpdate(input.registrationId, data));
  const pending = await prisma.pendingRegistration.findUnique({ where: { id: input.registrationId } });
  if (!pending) {
    throw new AppError('Lần đăng ký này đã hết hạn, vui lòng đăng ký lại', 404);
  }
  if (count === 0) {
    throw resendRefusedError(pending.sendCount);
  }

  await sendVerificationCode(pending.email, code, 'register');
  return { message: 'Đã gửi lại mã' };
}

// Bước 2: đúng mã thì mới tạo tài khoản, và đăng nhập luôn
export async function verifyRegistration(input: VerifyRegistrationInput) {
  const { count } = await prisma.pendingRegistration.updateMany(codeAttemptUpdate(input.registrationId));
  const pending = await prisma.pendingRegistration.findUnique({ where: { id: input.registrationId } });
  if (!pending) {
    throw new AppError('Lần đăng ký này đã hết hạn, vui lòng đăng ký lại', 404);
  }
  if (count === 0) {
    throw codeUsedUpError();
  }
  if (!isCodeCorrect(input.code, pending.codeHash)) {
    throw wrongCodeError();
  }

  try {
    const [user] = await prisma.$transaction([
      prisma.user.create({
        data: {
          email: pending.email,
          passwordHash: pending.passwordHash,
          fullName: pending.fullName,
          phone: pending.phone,
          dateOfBirth: pending.dateOfBirth,
        },
      }),
      prisma.pendingRegistration.deleteMany({ where: { email: pending.email } }),
    ]);
    return createSession(user);
  } catch (err) {
    // P2002: trong lúc chờ nhập mã, email này đã được đăng ký (ví dụ bằng Google).
    // Để database tự chặn trùng nên không sợ 2 request cùng lúc.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Email này đã được đăng ký', 409);
    }
    throw err;
  }
}
