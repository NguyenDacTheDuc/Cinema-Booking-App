export const DEFAULT_SEAT_TYPE_ID = 1;
export const CLEANING_MINUTES = 15;
export const SEAT_LOCK_MINUTES = 5;
export const ONLINE_SALES_CUTOFF_MINUTES = 15;
export const MAX_SEATS_PER_BOOKING = 8;

// Giới hạn số lần đăng nhập sai
export const LOGIN_WINDOW_MINUTES = 15;
export const MAX_FAILED_LOGINS_PER_ACCOUNT = 10;
export const MAX_FAILED_LOGINS_PER_IP = 50;

// Mã định danh của web với Google (không phải bí mật), phải giống mã ở frontend/src/utils/google.ts
export const DEFAULT_GOOGLE_CLIENT_ID = '1077528166017-afegqub31t3v9eoq3hf0jjgu8666tc39.apps.googleusercontent.com';

// Mã xác nhận email khi đăng ký
export const CODE_VALID_MINUTES = 10;
export const CODE_RESEND_SECONDS = 60;
export const MAX_CODE_ATTEMPTS = 5; // số lần nhập sai cho mỗi mã
export const MAX_CODE_SENDS = 5; // số email cho mỗi lần đăng ký, tính cả email đầu tiên
export const REGISTRATION_KEEP_HOURS = 24; // đăng ký bỏ dở quá lâu thì xóa

// Giới hạn số email gửi đi, tránh bị lợi dụng để spam và hết lượt gửi trong ngày của Gmail
export const EMAIL_WINDOW_MINUTES = 60;
export const MAX_REGISTERS_PER_EMAIL = 5;
export const MAX_EMAILS_PER_IP = 20;

// Các trang web được phép gọi API từ trình duyệt (CORS).
// Đổi tên miền thì đặt biến CORS_ORIGINS, nhiều địa chỉ cách nhau bằng dấu phẩy.
export const DEFAULT_CORS_ORIGINS = 'http://localhost:5173,https://thientruongcinema.onrender.com';
