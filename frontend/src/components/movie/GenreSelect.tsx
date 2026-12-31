import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Genre } from '../../types/movie'
import { toSlug } from '../../utils/slug'
import { ChevronDownIcon } from '../icons/Icons'

interface GenreSelectProps {
  genres: Genre[]
  value: string // id thể loại, rỗng là tất cả
  onChange: (value: string) => void
}

const ALL_LABEL = 'Tất cả thể loại'

// Ô chọn thể loại: danh sách chỉ hiện vài dòng rồi cuộn, và gõ được tên để tìm nhanh (không cần gõ dấu)
function GenreSelect({ genres, value, onChange }: GenreSelectProps) {
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [activeIndex, setActiveIndex] = useState(0) // dòng đang được tô khi dùng phím mũi tên
  const inputRef = useRef<HTMLInputElement>(null)

  const currentName = genres.find((genre) => String(genre.id) === value)?.name ?? ALL_LABEL
  const search = toSlug(keyword)
  const options = [
    ...(keyword.trim() ? [] : [{ value: '', label: ALL_LABEL }]),
    ...genres
      .filter((genre) => !keyword.trim() || (search && toSlug(genre.name).includes(search)))
      .map((genre) => ({ value: String(genre.id), label: genre.name })),
  ]

  function openList() {
    if (open) return
    setKeyword('')
    // Danh sách lúc mở có "Tất cả thể loại" ở đầu nên vị trí lệch 1; không tìm thấy (-1) thì về đầu
    setActiveIndex(genres.findIndex((genre) => String(genre.id) === value) + 1)
    setOpen(true)
  }

  function closeList() {
    setOpen(false)
    setKeyword('')
  }

  function choose(newValue: string) {
    closeList()
    if (newValue !== value) onChange(newValue)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) openList()
      else setActiveIndex((index) => Math.min(Math.max(index + (e.key === 'ArrowDown' ? 1 : -1), 0), options.length - 1))
    } else if (e.key === 'Enter' && open) {
      e.preventDefault()
      const option = options[activeIndex]
      if (option) choose(option.value)
    } else if (e.key === 'Escape') {
      closeList()
    }
  }

  return (
    <div className="relative w-full sm:w-64">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Lọc theo thể loại"
        aria-expanded={open}
        aria-controls="genre-options"
        autoComplete="off"
        value={open ? keyword : currentName}
        placeholder="Nhập tên thể loại..."
        onChange={(e) => {
          setOpen(true)
          setKeyword(e.target.value)
          setActiveIndex(0)
        }}
        onClick={openList}
        onFocus={openList}
        onBlur={closeList}
        onKeyDown={handleKeyDown}
        className="w-full rounded border border-gray-300 bg-white py-2.5 pr-10 pl-4 text-lg focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40"
      />
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2" />

      {open && (
        <ul
          id="genre-options"
          role="listbox"
          // Bấm vào danh sách hoặc kéo thanh cuộn không làm ô nhập mất con trỏ (nếu mất thì danh sách đóng lại)
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded border border-gray-300 bg-white shadow-lg"
        >
          {options.length === 0 && <li className="px-4 py-2 text-lg text-navy/60">Không có thể loại này</li>}
          {options.map((option, index) => (
            <li
              key={option.value}
              ref={(el) => {
                if (index === activeIndex) el?.scrollIntoView({ block: 'nearest' })
              }}
              role="option"
              aria-selected={option.value === value}
              onClick={() => {
                choose(option.value)
                inputRef.current?.blur()
              }}
              className={`cursor-pointer px-4 py-2 text-lg hover:bg-sky/15 ${index === activeIndex ? 'bg-sky/15' : ''} ${
                option.value === value ? 'font-semibold text-title' : ''
              }`}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default GenreSelect
