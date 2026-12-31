// Khớp với SEAT_LOCK_MINUTES ở backend
const SEAT_HOLD_SECONDS = 5 * 60

// Số giây giữ ghế còn lại. Đồng hồ trang chỉ cập nhật mỗi giây nên chặn trên ở 5:00
export function getHoldSecondsLeft(lockedUntil: string, now: number) {
  const seconds = Math.ceil((new Date(lockedUntil).getTime() - now) / 1000)
  return Math.min(Math.max(seconds, 0), SEAT_HOLD_SECONDS)
}
