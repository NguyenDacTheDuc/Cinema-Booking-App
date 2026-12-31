import { useEffect, useRef, useState } from 'react'

const SCAN_INTERVAL_MS = 200
const MAX_FRAME_WIDTH = 640 // thu nhỏ hình trước khi đọc cho nhẹ máy

interface QrScannerProps {
  onScan: (text: string) => void // gọi 1 lần khi đọc được mã, sau đó dừng quét
}

function getCameraError(err: unknown) {
  const name = err instanceof DOMException ? err.name : ''
  if (name === 'NotAllowedError') return 'Trình duyệt chưa được phép dùng camera. Hãy cho phép rồi thử lại, hoặc nhập mã bên dưới.'
  if (name === 'NotFoundError') return 'Không tìm thấy camera trên máy này. Bạn có thể nhập mã bên dưới.'
  if (name === 'NotReadableError') return 'Camera đang được ứng dụng khác sử dụng. Hãy tắt ứng dụng đó rồi thử lại.'
  return 'Không mở được camera. Bạn có thể nhập mã bên dưới.'
}

// Mở camera và đọc mã QR. Tắt camera khi component không còn hiển thị.
function QrScanner({ onScan }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onScanRef = useRef(onScan)
  const [error, setError] = useState<string | null>(null)
  const [mirrored, setMirrored] = useState(false)

  useEffect(() => {
    onScanRef.current = onScan
  }, [onScan])

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | undefined
    let timer: number | undefined

    async function start() {
      // Thư viện đọc QR chỉ tải khi mở trang này
      const [{ default: jsQR }, media] = await Promise.all([
        import('jsqr'),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }).then((result) => {
          stream = result
          return result
        }),
      ])
      const video = videoRef.current
      if (stopped || !video) {
        media.getTracks().forEach((track) => track.stop())
        return
      }

      // Camera trước (webcam laptop): lật hình như soi gương cho dễ canh vé, không ảnh hưởng việc đọc mã
      setMirrored(media.getVideoTracks()[0]?.getSettings().facingMode !== 'environment')
      video.srcObject = media
      await video.play()

      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d', { willReadFrequently: true })

      function scan() {
        if (stopped || !video || !context) return
        if (video.videoWidth > 0) {
          const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth)
          canvas.width = Math.round(video.videoWidth * scale)
          canvas.height = Math.round(video.videoHeight * scale)
          context.drawImage(video, 0, 0, canvas.width, canvas.height)
          const frame = context.getImageData(0, 0, canvas.width, canvas.height)
          const text = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })?.data
          if (text) {
            stopped = true
            onScanRef.current(text)
            return
          }
        }
        timer = window.setTimeout(scan, SCAN_INTERVAL_MS)
      }
      scan()
    }

    start().catch((err: unknown) => {
      if (!stopped) setError(getCameraError(err))
    })

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  if (error) return <p className="rounded bg-red-50 px-4 py-3 text-red-700">{error}</p>

  return (
    <div className="relative overflow-hidden rounded-lg bg-black">
      <video ref={videoRef} muted playsInline className={`aspect-[4/3] w-full object-cover ${mirrored ? '-scale-x-100' : ''}`} />
      {/* Khung canh vé */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
        <div className="aspect-square h-3/5 rounded-lg border-2 border-white/80" />
      </div>
    </div>
  )
}

export default QrScanner
