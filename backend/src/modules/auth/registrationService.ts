import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import {
  CODE_RESEND_SECONDS,
  CODE_VALID_MINUTES,
  MAX_CODE_ATTEMPTS,
  MAX_CODE_SENDS,
  REGISTRATION_KEEP_HOURS,
} from '../../config/constants';
import { AppError } from '../../utils/appError';
import { sendVerificationCode } from '../../utils/email';
import { createSession, SALT_ROUNDS, toDateOnly } from './authService';
import { RegisterInput, ResendCodeInput, VerifyRegistrationInput } from './authValidator';

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

function createCode(): string {
  return String(randomInt(1_000_000)).padStart(6, '0');
}

// Không lưu mã gốc. Dùng HMAC với khóa bí mật vì mã chỉ có 6 số,
// băm thường thì ai đọc được database cũng thử hết được các mã.
function hashCode(code: string): string {
  return createHmac('sha256', process.env.JWT_SECRET as string).update(code).digest('hex');
}

function getCodeExpiry(): Date {
  return new Date(Date.now() + CODE_VALID_MINUTES * MS_PER_MINUTE);
}

// Bước 1: giữ tạm thông tin đăng ký và gửi mã, chưa tạo tài khoản.
// Mỗi lần đăng ký có id riêng và mã riêng: nếu người lạ cũng đăng ký bằng email này thì mã của họ
// không dùng được cho lần đăng ký của chủ email, nên không cài được mật khẩu của họ vào tài khoản.
export async function startRegistration(input: RegisterInput) {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) {
    throw new AppError('Email này đã được đăng ký', 409);
  }

  // Dọn các lần đăng ký bỏ dở
  const oldest = new Date(Date.now() - REGISTRATION_KEEP_HOURS * MS_PER_HOUR);
  await prisma.pendingRegistration.deleteMany({ where: { createdAt: { lt: oldest } } });

  const code = createCode();
  const pending = await prisma.pendingRegistration.create({
    data: {
      email: input.email,
      passwordHash: await bcrypt.hash(input.password, SALT_ROUNDS),
      fullName: input.fullName,
      phone: input.phone,
      dateOfBirth: toDateOnly(input.dateOfBirth),
      codeHash: hashCode(code),
      codeExpiresAt: getCodeExpiry(),
    },
  });
  await sendVerificationCode(pending.email, code, CODE_VALID_MINUTES);

  return { registrationId: pending.id, email: pending.email };
}

export async function resendCode(input: ResendCodeInput) {
  const code = createCode();
  // Điều kiện nằm ngay trong câu update để bấm nhiều lần cùng lúc cũng chỉ gửi một email
  const { count } = await prisma.pendingRegistration.updateMany({
    where: {
      id: input.registrationId,
      sendCount: { lt: MAX_CODE_SENDS },
      lastSentAt: { lte: new Date(Date.now() - CODE_RESEND_SECONDS * MS_PER_SECOND) },
    },
    data: {
      codeHash: hashCode(code),
      codeExpiresAt: getCodeExpiry(),
      attempts: 0,
      lastSentAt: new Date(),
      sendCount: { increment: 1 },
    },
  });

  const pending = await prisma.pendingRegistration.findUnique({ where: { id: input.registrationId } });
  if (!pending) {
    throw new AppError('Lần đăng ký này đã hết hạn, vui lòng đăng ký lại', 404);
  }
  if (count === 0) {
    throw pending.sendCount >= MAX_CODE_SENDS
      ? new AppError('Bạn đã yêu cầu gửi mã quá nhiều lần, vui lòng đăng ký lại sau', 429)
      : new AppError(`Vui lòng đợi ${CODE_RESEND_SECONDS} giây giữa hai lần gửi mã`, 429);
  }

  await sendVerificationCode(pending.email, code, CODE_VALID_MINUTES);
  return { message: 'Đã gửi lại mã' };
}

// Bước 2: đúng mã thì mới tạo tài khoản, và đăng nhập luôn
export async function verifyRegistration(input: VerifyRegistrationInput) {
  // Tính một lần nhập trước khi so mã, để gửi nhiều request cùng lúc cũng không vượt quá số lần cho phép
  const { count } = await prisma.pendingRegistration.updateMany({
    where: { id: input.registrationId, attempts: { lt: MAX_CODE_ATTEMPTS }, codeExpiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  });
  const pending = await prisma.pendingRegistration.findUnique({ where: { id: input.registrationId } });
  if (!pending) {
    throw new AppError('Lần đăng ký này đã hết hạn, vui lòng đăng ký lại', 404);
  }
  if (count === 0) {
    throw new AppError('Mã đã hết hạn hoặc nhập sai quá nhiều lần, vui lòng gửi lại mã mới', 400);
  }
  if (!timingSafeEqual(Buffer.from(hashCode(input.code)), Buffer.from(pending.codeHash))) {
    throw new AppError('Mã xác nhận không đúng', 400);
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
