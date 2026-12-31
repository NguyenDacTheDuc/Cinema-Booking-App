const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const BOOKING_CODE = /\bCB[A-Z2-9]{8}\b/gi;

// Ngày tháng đứng trước để "01-01-2027 20:00" không bị nhầm là số điện thoại
const DATE = String.raw`\b\d{1,2}[-.]\d{1,2}[-.]20\d{2}\b|\b20\d{2}-\d{1,2}-\d{1,2}\b`;
const PHONE = String.raw`(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)`;
const LONG_NUMBER = String.raw`(?<!\d)\d{3,}(?:[\s.-]?\d{3,}){2,}(?!\d)`; // thẻ ngân hàng, số tài khoản, CCCD
const NUMBERS = new RegExp(`(${DATE})|${PHONE}|${LONG_NUMBER}`, 'g');

// Che thông tin cá nhân khách lỡ gõ vào câu hỏi trước khi gửi cho dịch vụ AI
export function maskPersonalInfo(text: string): string {
  return text
    .replace(EMAIL, '[email đã ẩn]')
    .replace(BOOKING_CODE, '[mã vé đã ẩn]')
    .replace(NUMBERS, (match, date?: string) => (date ? match : '[số đã ẩn]'));
}
