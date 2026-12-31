// Xếp ghế của 1 hàng vào đúng cột. Cột đã bị admin xóa ghế là null,
// để sơ đồ chừa chỗ trống thay vì dồn các ghế sau sang trái.
// Ví dụ hàng còn ghế 1, 2, 4 -> [ghế 1, ghế 2, null, ghế 4]
export function toSeatSlots<T extends { columnNumber: number }>(seats: T[]): (T | null)[] {
  const slots: (T | null)[] = Array(Math.max(0, ...seats.map((seat) => seat.columnNumber))).fill(null)
  for (const seat of seats) slots[seat.columnNumber - 1] = seat
  return slots
}
