export const DEFAULT_SEAT_TYPE_ID = 1;
export const CLEANING_MINUTES = 15;
export const SEAT_LOCK_MINUTES = 5;
export const ONLINE_SALES_CUTOFF_MINUTES = 15;
// Bấm thanh toán xong, khách có chừng này phút để trả tiền trên trang VNPay.
// Ghế được giữ thêm vài phút sau đó, phòng khi VNPay báo kết quả trễ.
export const PAYMENT_MINUTES = 10;
export const PAYMENT_GRACE_MINUTES = 2;
export const MAX_SEATS_PER_BOOKING = 8;
export const MAX_FOOD_QUANTITY = 10; // số phần tối đa của mỗi món trong 1 đơn
// Khách hủy vé đã thanh toán chậm nhất trước giờ chiếu chừng này giờ.
// Đổi thì đổi cả frontend/src/utils/bookingStatus.ts
export const CANCEL_BEFORE_HOURS = 9;
export const CHECK_IN_EARLY_MINUTES = 60; // suất chiếu ngay sau nửa đêm: cho vào sớm từ ngày hôm trước

// Giới hạn số lần đăng nhập sai
export const LOGIN_WINDOW_MINUTES = 15;
export const MAX_FAILED_LOGINS_PER_ACCOUNT = 10;
export const MAX_FAILED_LOGINS_PER_IP = 50;

// Mã định danh của web với Google (không phải bí mật), phải giống mã ở frontend/src/utils/google.ts
export const DEFAULT_GOOGLE_CLIENT_ID = '1077528166017-afegqub31t3v9eoq3hf0jjgu8666tc39.apps.googleusercontent.com';

// Mã 6 số gửi qua email khi đăng ký và khôi phục mật khẩu.
// Đổi CODE_VALID_MINUTES, CODE_RESEND_SECONDS thì đổi cả frontend/src/utils/verificationCode.ts
export const CODE_VALID_MINUTES = 3;
export const CODE_RESEND_SECONDS = 60;
export const MAX_CODE_ATTEMPTS = 4; // số lần nhập sai cho mỗi mã
export const MAX_CODE_SENDS = 5; // số email cho mỗi lần đăng ký hoặc khôi phục, tính cả email đầu tiên
export const CODE_KEEP_HOURS = 24; // đăng ký, khôi phục bỏ dở quá lâu thì xóa

// Giới hạn số email gửi đi, tránh bị lợi dụng để spam và hết lượt gửi trong ngày của Gmail
export const EMAIL_WINDOW_MINUTES = 60;
export const MAX_REQUESTS_PER_EMAIL = 5; // tính riêng cho đăng ký và khôi phục mật khẩu
export const MAX_EMAILS_PER_IP = 20;

// Trợ lý AI: giới hạn số câu hỏi để không dùng quá gói miễn phí
export const CHAT_DAILY_LIMIT = 20; // số câu mỗi khách được hỏi trong 1 ngày
export const CHAT_DAILY_LIMIT_ALL = 100; // số câu cả website được hỏi trong 1 ngày
export const CHAT_PER_MINUTE = 5;
export const CHAT_MAX_LENGTH = 300; // số ký tự tối đa của 1 câu hỏi
export const CHAT_HISTORY_SIZE = 6; // số tin nhắn trước đó gửi kèm, để AI hiểu câu hỏi nối tiếp

// Các trang web được phép gọi API từ trình duyệt (CORS).
// Đổi tên miền thì đặt biến CORS_ORIGINS, nhiều địa chỉ cách nhau bằng dấu phẩy.
export const DEFAULT_CORS_ORIGINS = 'http://localhost:5173,https://thientruongcinema.onrender.com';


export function getCorsOrigins(): string[] {
  return (process.env.CORS_ORIGINS || DEFAULT_CORS_ORIGINS).split(',').map((origin) => origin.trim());
}
