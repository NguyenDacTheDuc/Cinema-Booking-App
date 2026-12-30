import { useState } from 'react'

// Chia trang ngay trên trình duyệt cho danh sách đã tải về đủ.
// filterKey: chuỗi gộp các bộ lọc đang chọn, đổi bộ lọc thì tự về trang 1.
export function usePagination<T>(rows: T[], pageSize: number, filterKey = '') {
  const [current, setCurrent] = useState({ page: 1, filterKey })

  // Xóa hết dòng ở trang cuối thì lùi về trang còn dữ liệu
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const page = current.filterKey === filterKey ? Math.min(current.page, totalPages) : 1
  const start = (page - 1) * pageSize

  return {
    pageRows: rows.slice(start, start + pageSize),
    start, // số dòng đứng trước trang này, dùng để đánh STT liên tục
    pagination: {
      page,
      pageSize,
      total: rows.length,
      onChange: (newPage: number) => setCurrent({ page: newPage, filterKey }),
    },
  }
}
