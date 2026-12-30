import bcrypt from 'bcrypt';
import { Prisma, User } from '@prisma/client';
import prisma from '../../config/prisma';
import { signToken } from '../../utils/jwt';
import { AppError } from '../../utils/appError';
import { verifyGoogleToken } from '../../utils/googleToken';
import {
  LoginInput,
  GoogleLoginInput,
  GoogleRegisterInput,
  GoogleLinkInput,
  UpdateProfileInput,
  PasswordChangeInput,
} from './authValidator';

export const SALT_ROUNDS = 10;

// Không bao giờ trả passwordHash ra ngoài client, chỉ cho biết tài khoản có mật khẩu hay không
function toSafeUser(user: User) {
  const { passwordHash, googleId: _googleId, tokenVersion: _tokenVersion, ...safeUser } = user;
  return { ...safeUser, hasPassword: passwordHash !== null };
}

// Cấp token cho tài khoản đã xác thực xong, tài khoản bị khóa thì từ chối
export function createSession(user: User) {
  if (user.status !== 'active') {
    throw new AppError('Tài khoản đã bị khóa', 403);
  }
  const token = signToken({ userId: user.id, role: user.role, tokenVersion: user.tokenVersion });
  return { token, user: toSafeUser(user) };
}

// "2004-11-22" -> Date 2004-11-22T00:00:00.000Z (để ghi vào cột DATE)
export function toDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  // Dùng chung 1 thông báo cho cả "sai email" và "sai mật khẩu",
  // không để lộ cho người ngoài biết email nào đã tồn tại trong hệ thống.
  // Tài khoản tạo bằng Google không có mật khẩu nên cũng không đăng nhập được ở đây.
  if (!user?.passwordHash) {
    throw new AppError('Email hoặc mật khẩu không đúng', 401);
  }

  const isMatch = await bcrypt.compare(input.password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Email hoặc mật khẩu không đúng', 401);
  }

  return createSession(user);
}

// Bấm nút Google. Tài khoản Google đã liên kết thì đăng nhập luôn, chưa thì báo cho frontend bước tiếp theo:
// - link: email đã có tài khoản, phải nhập mật khẩu để chứng minh là chủ rồi mới liên kết.
//   Không tự liên kết vì lúc đăng ký web không xác minh email: người khác có thể đã đăng ký trước bằng email này.
// - register: chưa có tài khoản, cần điền thêm số điện thoại và ngày sinh (Google không cung cấp)
export async function googleLogin(input: GoogleLoginInput) {
  const google = await verifyGoogleToken(input.credential);

  const linkedUser = await prisma.user.findUnique({ where: { googleId: google.googleId } });
  if (linkedUser) {
    return createSession(linkedUser);
  }

  const sameEmailUser = await prisma.user.findUnique({ where: { email: google.email }, select: { id: true } });
  const nextStep = sameEmailUser ? 'link' : 'register';
  return { nextStep, email: google.email, fullName: google.fullName };
}

// Tạo tài khoản mới từ Google: email lấy từ mã Google, các thông tin còn lại khách tự điền
export async function googleRegister(input: GoogleRegisterInput) {
  const google = await verifyGoogleToken(input.credential);

  try {
    const user = await prisma.user.create({
      data: {
        email: google.email,
        googleId: google.googleId,
        fullName: input.fullName,
        phone: input.phone,
        dateOfBirth: toDateOnly(input.dateOfBirth),
      },
    });
    return createSession(user);
  } catch (err) {
    // Trùng email hoặc trùng tài khoản Google
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Email này đã được đăng ký', 409);
    }
    throw err;
  }
}

// Liên kết Google vào tài khoản đã có cùng email, sau đó đăng nhập được bằng cả hai cách
export async function googleLink(input: GoogleLinkInput) {
  const google = await verifyGoogleToken(input.credential);

  const user = await prisma.user.findUnique({ where: { email: google.email } });
  if (!user) {
    throw new AppError('Không tìm thấy tài khoản dùng email này', 404);
  }
  if (user.googleId && user.googleId !== google.googleId) {
    throw new AppError('Tài khoản này đã liên kết với một tài khoản Google khác', 409);
  }

  // Trả 400 giống đổi mật khẩu: mã Google vẫn hợp lệ, chỉ là nhập sai mật khẩu
  if (!user.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new AppError('Mật khẩu không đúng', 400);
  }
  if (user.status !== 'active') {
    throw new AppError('Tài khoản đã bị khóa', 403);
  }

  const linkedUser = await prisma.user.update({ where: { id: user.id }, data: { googleId: google.googleId } });
  return createSession(linkedUser);
}

export async function getProfile(userId: number) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError('Không tìm thấy người dùng', 404);
  }
  return toSafeUser(user);
}

export async function updateProfile(userId: number, input: UpdateProfileInput) {
  // Chỉ đưa vào những trường thực sự được gửi lên, bỏ qua trường undefined
  // (bắt buộc vì tsconfig bật exactOptionalPropertyTypes)
  const data: Prisma.UserUpdateInput = {};
  if (input.fullName !== undefined) data.fullName = input.fullName;
  if (input.avatar !== undefined) data.avatar = input.avatar;
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.gender !== undefined) data.gender = input.gender;
  // Validator trả ngày sinh dạng chuỗi "YYYY-MM-DD", đổi sang Date trước khi lưu
  if (input.dateOfBirth !== undefined) data.dateOfBirth = toDateOnly(input.dateOfBirth);

  const user = await prisma.user.update({ where: { id: userId }, data });
  return toSafeUser(user);
}

export async function changePassword(userId: number, input: PasswordChangeInput) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError('Không tìm thấy người dùng', 404);
  }

  if (!user.passwordHash) {
    throw new AppError('Tài khoản này đăng nhập bằng Google nên không có mật khẩu để đổi', 409);
  }

  // Phải nhập đúng mật khẩu đang dùng mới được đổi (phòng trường hợp người khác dùng máy đang đăng nhập sẵn).
  // Trả 400 chứ không phải 401: người dùng vẫn đăng nhập hợp lệ, chỉ là nhập sai mật khẩu cũ
  const isMatch = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Mật khẩu hiện tại không đúng', 400);
  }

  const passwordHash = await bcrypt.hash(input.newPassword, SALT_ROUNDS);
  // Tăng tokenVersion để đăng xuất các thiết bị khác, rồi cấp token mới cho thiết bị đang dùng
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, tokenVersion: { increment: 1 } },
  });
  return createSession(updated);
}
