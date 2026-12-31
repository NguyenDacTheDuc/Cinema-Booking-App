// "2026-09-25T00:00:00.000Z" -> "25/09/2026"
// Đọc theo UTC vì cột DATE của backend được lưu lúc 00:00 UTC
export function formatDate(value: string | null): string {
  if (!value) return 'Đang cập nhật';
  const date = new Date(value);
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${date.getUTCFullYear()}`;
}

// 4.333 -> "4,3" (điểm sao trung bình)
export function formatRating(value: number): string {
  return value.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
}

// 190000 hoặc "190000.00" -> "190.000 ₫"
export function formatMoney(value: number | string | null): string {
  return `${Number(value ?? 0).toLocaleString('vi-VN')} ₫`;
}


// "2026-10-10T05:30:00.000Z" -> "12:30 10/10/2026" (giờ Việt Nam)
export function formatDateTime(value: string): string {
  const date = new Date(new Date(value).getTime() + 7 * 60 * 60 * 1000);
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} ${pad(date.getUTCDate())}/${pad(
    date.getUTCMonth() + 1,
  )}/${date.getUTCFullYear()}`;
}
