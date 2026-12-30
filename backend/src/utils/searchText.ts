// Đưa chuỗi về dạng chữ thường, không dấu để tìm kiếm.
// Ví dụ "Lật Mặt" -> "lat mat", "Địa Đạo" -> "dia dao"
export function toSearchText(value: string): string {
  return value
    .normalize('NFD') // tách dấu ra khỏi chữ cái
    .replace(/[\u0300-\u036f]/g, '') // bỏ các dấu vừa tách
    .toLowerCase()
    .replace(/đ/g, 'd') // "đ" không tách dấu được bằng normalize
    .trim();
}
