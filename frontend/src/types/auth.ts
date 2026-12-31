export type UserRole = 'admin' | 'customer';
export type UserStatus = 'active' | 'inactive';

// Thông tin người dùng backend trả về (không bao giờ có mật khẩu)
export interface User {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  gender: string | null;
  dateOfBirth: string; // dạng ISO, ví dụ "2004-11-22T00:00:00.000Z"
  avatar: string | null;
  role: UserRole;
  status: UserStatus;
  hasPassword?: boolean; // false: tài khoản tạo bằng Google. Danh sách khách hàng của admin không có trường này
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  dateOfBirth: string; // dạng "YYYY-MM-DD"
}

// Đăng ký tay: backend đã gửi mã 6 số tới email, chưa tạo tài khoản
export interface PendingRegistration {
  registrationId: string;
  email: string;
}

export interface VerifyRegistrationInput {
  registrationId: string;
  code: string;
}

// Khôi phục mật khẩu: backend đã gửi mã 6 số tới email
export interface PendingPasswordReset {
  resetId: string;
  email: string;
}

export interface FinishPasswordResetInput {
  resetId: string;
  code: string;
  newPassword: string;
}

// Đăng nhập, đăng ký thành công đều trả về token kèm thông tin người dùng
export interface AuthResult {
  token: string;
  user: User;
}

// Bấm nút Google mà chưa đăng nhập được ngay:
// register: chưa có tài khoản, điền thêm thông tin; link: email đã có tài khoản, nhập mật khẩu để liên kết
export interface GoogleNextStep {
  nextStep: 'register' | 'link';
  email: string;
  fullName: string;
  credential: string; // mã Google, gửi lại cho backend ở bước tiếp theo
}

export interface GoogleRegisterInput {
  credential: string;
  fullName: string;
  phone: string;
  dateOfBirth: string; // dạng "YYYY-MM-DD"
}

export interface GoogleLinkInput {
  credential: string;
  password: string;
}

export type Gender = 'male' | 'female' | 'other';

// Sửa hồ sơ (PUT /auth/me): không gửi trường nào thì giữ nguyên trường đó
export interface UpdateProfileInput {
  fullName: string;
  phone: string;
  gender?: Gender;
  avatar?: string; // ảnh dạng "data:image/jpeg;base64,...", rỗng là xóa ảnh
}

// Đổi mật khẩu: phải nhập đúng mật khẩu hiện tại
export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}
