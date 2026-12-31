// Ảnh đại diện chỉ hiện nhỏ nên thu về 256px, còn khoảng vài chục KB
const AVATAR_SIZE = 256
const JPEG_QUALITY = 0.85

// Cắt phần vuông ở giữa ảnh, thu nhỏ và đổi sang chuỗi "data:image/jpeg;base64,..." để gửi lên backend.
// Báo lỗi (throw) nếu file không phải ảnh hoặc trình duyệt không đọc được.
export async function toAvatarImage(file: File) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_SIZE
  canvas.height = AVATAR_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh')

  // JPEG không có nền trong suốt, tô trắng để ảnh PNG không bị nền đen
  context.fillStyle = '#fff'
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE)
  context.imageSmoothingQuality = 'high'
  const side = Math.min(image.width, image.height)
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE)
  image.close()
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY)
}
