// Mã 6 số gửi qua email, khớp với các hằng số trong backend/src/config/constants.ts
export const CODE_LENGTH = 6;
export const CODE_VALID_MINUTES = 3;
export const CODE_RESEND_SECONDS = 60;

// Dán "123 456" cũng nhận, chỉ giữ lại các chữ số
export function cleanCode(value: string) {
  return value.replace(/\D/g, '').slice(0, CODE_LENGTH);
}
