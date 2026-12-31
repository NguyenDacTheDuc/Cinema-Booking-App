// 190000 hoặc "190000.00" -> "190.000 ₫"
export function formatMoney(value: { toString(): string }): string {
  return `${Number(value).toLocaleString('vi-VN')} ₫`;
}
