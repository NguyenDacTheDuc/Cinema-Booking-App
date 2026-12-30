import type { User } from '../../types/auth';
import { LockIcon, TicketIcon, UserIcon } from '../icons/Icons';

// Các mục tài khoản, dùng chung cho menu thả xuống ở header và menu trái của trang Tài khoản
const accountMenu = [
  { label: 'Vé của tôi', to: '/account/tickets', Icon: TicketIcon },
  { label: 'Hồ sơ cá nhân', to: '/account/profile', Icon: UserIcon },
  { label: 'Đổi mật khẩu', to: '/account/password', Icon: LockIcon },
];

// Tài khoản tạo bằng Google không có mật khẩu nên ẩn mục Đổi mật khẩu (backend cũng từ chối đổi)
export function getAccountMenu(user: User) {
  return user.hasPassword === false ? accountMenu.filter((item) => item.to !== '/account/password') : accountMenu;
}
