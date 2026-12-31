interface PaginationProps {
  page: number
  pageSize: number
  total: number // tổng số dòng của mọi trang
  onChange: (page: number) => void
}

// Các số trang cần hiện: trang đầu, trang cuối và các trang cạnh trang hiện tại.
// Ví dụ đang ở trang 5 trên 10: 1 … 4 5 6 … 10
function getPageItems(page: number, totalPages: number) {
  const items: (number | string)[] = []
  let previous = 0
  for (let i = 1; i <= totalPages; i++) {
    if (i !== 1 && i !== totalPages && Math.abs(i - page) > 1) continue
    if (i - previous > 1) items.push(`gap-${i}`)
    items.push(i)
    previous = i
  }
  return items
}

const buttonClass =
  'min-w-10 rounded border px-3 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-40'
const normalClass = 'border-gray-300 bg-white enabled:hover:border-title enabled:hover:text-title'

// Thanh phân trang dưới bảng. Danh sách vừa 1 trang thì không hiện.
function Pagination({ page, pageSize, total, onChange }: PaginationProps) {
  const totalPages = Math.ceil(total / pageSize)
  if (totalPages <= 1) return null

  return (
    <nav aria-label="Phân trang" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-navy/70">
        Hiển thị {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} trên {total}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1} className={`${buttonClass} ${normalClass}`}>
          Trước
        </button>
        {getPageItems(page, totalPages).map((item) =>
          typeof item === 'string' ? (
            <span key={item} className="px-1 text-navy/50">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onChange(item)}
              aria-label={`Trang ${item}`}
              aria-current={item === page ? 'page' : undefined}
              className={`${buttonClass} ${item === page ? 'border-title bg-title font-semibold text-white' : normalClass}`}
            >
              {item}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= totalPages}
          className={`${buttonClass} ${normalClass}`}
        >
          Sau
        </button>
      </div>
    </nav>
  )
}

export default Pagination
