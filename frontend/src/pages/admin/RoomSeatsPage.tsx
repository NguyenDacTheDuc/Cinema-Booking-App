import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { getErrorMessage } from '../../api/axiosClient'
import { getAllCinemas } from '../../api/cinemaApi'
import { changeSeatType, getRoomsByCinema, getSeatsByRoom, removeSeat } from '../../api/roomApi'
import { getSeatTypes } from '../../api/seatTypeApi'
import NoticeModal from '../../components/common/NoticeModal'
import { useFetch } from '../../hooks/useFetch'
import type { Seat } from '../../types/cinema'

// Màu cho từng loại ghế, theo thứ tự trong danh sách loại ghế (loại mặc định "thường" đứng đầu)
const SEAT_COLORS = [
  'bg-gray-200 text-navy',
  'bg-amber-400 text-white',
  'bg-rose-500 text-white',
  'bg-violet-500 text-white',
  'bg-emerald-500 text-white',
  'bg-sky-600 text-white',
]

// Số ghế gửi lên cùng lúc khi đổi cả hàng, tránh làm backend quá tải
const BATCH_SIZE = 5

// Dấu X phủ kín ô ghế đã xóa
function RemovedMark() {
  return (
    <svg className="size-full" viewBox="0 0 44 36" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
      <path d="M3 3 41 33M41 3 3 33" strokeLinecap="round" />
    </svg>
  )
}

// 75000 hoặc "75000.00" -> "75.000 ₫"
function formatMoney(value: number | string) {
  return `${Number(value).toLocaleString('vi-VN')} ₫`
}

// Admin: xem sơ đồ ghế của 1 phòng, đổi loại ghế hoặc xóa từng ghế.
// Chọn loại ghế hoặc "Xóa ghế" ở trên, rồi bấm vào từng ghế (hoặc tên hàng để đổi cả hàng).
function RoomSeatsPage() {
  const params = useParams()
  const cinemaId = Number(params.cinemaId)
  const roomId = Number(params.roomId)

  // Tên rạp, tên phòng để hiện tiêu đề (tìm trong danh sách vì backend không có API xem 1 phòng)
  const { data: cinemas } = useFetch(() => getAllCinemas(), [])
  const { data: rooms } = useFetch(() => getRoomsByCinema(cinemaId), [cinemaId])
  const cinema = cinemas?.find((item) => item.id === cinemaId)
  const room = rooms?.find((item) => item.id === roomId)

  const { data: seatTypes } = useFetch(() => getSeatTypes(), [])
  const { data: seats, loading, error } = useFetch(() => getSeatsByRoom(roomId), [roomId])

  // Loại ghế đang chọn để "tô" lên ghế; chưa chọn thì dùng loại đầu tiên
  const [selectedTypeId, setSelectedTypeId] = useState<number | null>(null)
  const activeTypeId = selectedTypeId ?? seatTypes?.[0]?.id ?? null

  // Đang chọn "Xóa ghế": bấm vào ghế là đánh dấu X thay vì đổi loại
  const [deleteMode, setDeleteMode] = useState(false)
  const [actionErrors, setActionErrors] = useState<string[]>([])

  // Ghế vừa đổi loại hoặc xóa: lưu lại để cập nhật sơ đồ ngay, không phải tải lại cả phòng
  const [changed, setChanged] = useState<Record<number, Seat>>({})
  const [savingIds, setSavingIds] = useState<number[]>([])

  const allSeats = (seats ?? []).map((seat) => changed[seat.id] ?? seat)

  // Gom ghế theo hàng: { A: [...], B: [...] } (backend đã sắp theo hàng rồi theo số ghế)
  const seatRows: { label: string; seats: Seat[] }[] = []
  for (const seat of allSeats) {
    const lastRow = seatRows[seatRows.length - 1]
    if (lastRow && lastRow.label === seat.rowLabel) lastRow.seats.push(seat)
    else seatRows.push({ label: seat.rowLabel, seats: [seat] })
  }

  function getColor(seatTypeId: number) {
    const index = (seatTypes ?? []).findIndex((type) => type.id === seatTypeId)
    return SEAT_COLORS[Math.max(index, 0) % SEAT_COLORS.length]
  }

  // Áp dụng lựa chọn đang chọn (loại ghế hoặc xóa) cho 1 hoặc nhiều ghế, bỏ qua ghế đã đúng sẵn.
  // Ghế nào lỗi thì giữ nguyên và báo riêng, các ghế khác vẫn đổi bình thường.
  async function applyToSeats(targets: Seat[]) {
    if (!deleteMode && activeTypeId === null) return
    const toChange = targets.filter((seat) => {
      if (savingIds.includes(seat.id)) return false
      return deleteMode ? !seat.isRemoved : seat.isRemoved || seat.seatTypeId !== activeTypeId
    })
    if (toChange.length === 0) return

    const ids = toChange.map((seat) => seat.id)
    const errors: string[] = []
    setSavingIds((prev) => [...prev, ...ids])
    for (let i = 0; i < toChange.length; i += BATCH_SIZE) {
      await Promise.all(
        toChange.slice(i, i + BATCH_SIZE).map(async (seat) => {
          try {
            const updated = await (deleteMode ? removeSeat(seat.id) : changeSeatType(seat.id, activeTypeId!))
            setChanged((prev) => ({ ...prev, [updated.id]: updated }))
          } catch (err) {
            errors.push(`${seat.rowLabel}${seat.columnNumber}: ${getErrorMessage(err)}`)
          }
        }),
      )
    }
    setSavingIds((prev) => prev.filter((id) => !ids.includes(id)))
    setActionErrors(errors)
  }

  return (
    <div>
      {/* Đường dẫn quay lại */}
      <p className="text-navy/60">
        <Link to="/admin/cinemas" className="text-title hover:underline">
          Rạp chiếu
        </Link>{' '}
        /{' '}
        <Link to={`/admin/cinemas/${cinemaId}`} className="text-title hover:underline">
          {cinema?.name ?? '...'}
        </Link>{' '}
        / {room?.name ?? '...'}
      </p>

      <h1 className="mt-2 text-3xl font-bold">Sơ đồ ghế{room && ` - ${room.name}`}</h1>
      <p className="mt-2 text-lg text-navy/70">
        {deleteMode
          ? 'Bấm vào ghế để đánh dấu X, khách sẽ không thấy ghế đó nữa. Muốn khôi phục thì chọn lại loại ghế rồi bấm vào ghế.'
          : 'Chọn loại ghế bên dưới, rồi bấm vào ghế để đổi. Bấm vào tên hàng (Hàng A, Hàng B...) để đổi cả hàng.'}
      </p>

      {/* Chọn loại ghế để tô, kèm số ghế hiện có của mỗi loại */}
      <div className="mt-6 flex flex-wrap gap-3">
        {(seatTypes ?? []).map((type) => {
          const isActive = !deleteMode && type.id === activeTypeId
          const count = allSeats.filter((seat) => !seat.isRemoved && seat.seatTypeId === type.id).length
          return (
            <button
              key={type.id}
              type="button"
              onClick={() => {
                setSelectedTypeId(type.id)
                setDeleteMode(false)
              }}
              className={`flex items-center gap-3 rounded border-2 bg-white px-4 py-2 text-left transition ${
                isActive ? 'border-title shadow' : 'border-transparent hover:border-gray-300'
              }`}
            >
              <span className={`size-6 rounded ${getColor(type.id)}`} />
              <span>
                <span className="block font-semibold">{type.name}</span>
                <span className="block text-sm text-navy/60">
                  {formatMoney(type.price)} · {count} ghế
                </span>
              </span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setDeleteMode(true)}
          aria-pressed={deleteMode}
          className={`flex items-center gap-3 rounded border-2 bg-white px-4 py-2 text-left transition ${
            deleteMode ? 'border-title shadow' : 'border-transparent hover:border-gray-300'
          }`}
        >
          <span className="size-6 rounded border border-red-300 text-red-600">
            <RemovedMark />
          </span>
          <span>
            <span className="block font-semibold">Xóa ghế</span>
            <span className="block text-sm text-navy/60">{allSeats.filter((seat) => seat.isRemoved).length} ghế</span>
          </span>
        </button>
      </div>

      <div className="mt-6 overflow-x-auto rounded bg-white p-6 shadow-sm">
        {loading && <p className="text-lg text-navy/60">Đang tải...</p>}
        {!loading && error && <p className="text-lg text-red-600">{error}</p>}
        {!loading && !error && seatRows.length === 0 && <p className="text-lg text-navy/60">Phòng này chưa có ghế.</p>}

        {seatRows.length > 0 && (
          <div className="mx-auto w-max">
            {/* Màn hình chiếu */}
            <div className="mx-auto mb-8 w-3/4">
              <div className="h-2 rounded-full bg-linear-to-r from-sky/30 via-sky to-sky/30" />
              <p className="mt-1 text-center text-sm tracking-[0.3em] text-navy/50">MÀN HÌNH</p>
            </div>

            <div className="space-y-2">
              {seatRows.map((row) => (
                <div key={row.label} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyToSeats(row.seats)}
                    title={`Đổi cả hàng ${row.label}`}
                    className="w-20 shrink-0 whitespace-nowrap rounded py-1 text-left font-semibold text-navy/60 hover:bg-cream hover:text-navy"
                  >
                    Hàng {row.label}
                  </button>
                  {row.seats.map((seat) => {
                    const label = `${seat.rowLabel}${seat.columnNumber}`
                    return (
                      <button
                        key={seat.id}
                        type="button"
                        onClick={() => applyToSeats([seat])}
                        disabled={savingIds.includes(seat.id)}
                        aria-label={seat.isRemoved ? `Ghế ${label} đã xóa` : undefined}
                        title={`Ghế ${label} - ${seat.isRemoved ? 'đã xóa' : seat.seatType.name}`}
                        className={`h-9 w-11 shrink-0 rounded-t-lg text-xs font-semibold transition hover:ring-2 hover:ring-title disabled:animate-pulse ${
                          seat.isRemoved ? 'border border-red-300 bg-white text-red-600' : getColor(seat.seatTypeId)
                        }`}
                      >
                        {seat.isRemoved ? <RemovedMark /> : label}
                      </button>
                    )
                  })}
                  {/* Khoảng trống bên phải bằng đúng cột "Hàng A" bên trái, để dãy ghế nằm giữa, thẳng với màn hình */}
                  <span className="w-20 shrink-0" aria-hidden="true" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {actionErrors.length > 0 && (
        <NoticeModal title="Không đổi được ghế" message={actionErrors.join('; ')} onClose={() => setActionErrors([])} />
      )}
    </div>
  )
}

export default RoomSeatsPage