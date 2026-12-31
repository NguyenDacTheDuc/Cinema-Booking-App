import type { Genre } from '../../types/movie'
import { AGE_RATINGS } from '../../utils/ageRating'

interface MovieFilterBarProps {
  genres: Genre[]
  genreId: string // rỗng là tất cả
  ageRating: string // rỗng là tất cả
  onChange: (genreId: string, ageRating: string) => void
}

const selectClass =
  'w-full rounded border border-gray-300 bg-white px-3 py-2.5 text-lg focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40 sm:w-64'

// Lọc phim theo thể loại và độ tuổi, dùng chung được với ô tìm tên phim trên header
function MovieFilterBar({ genres, genreId, ageRating, onChange }: MovieFilterBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-8">
      <select
        value={genreId}
        onChange={(e) => onChange(e.target.value, ageRating)}
        className={selectClass}
        aria-label="Lọc theo thể loại"
      >
        <option value="">Tất cả thể loại</option>
        {genres.map((genre) => (
          <option key={genre.id} value={genre.id}>
            {genre.name}
          </option>
        ))}
      </select>
      <select
        value={ageRating}
        onChange={(e) => onChange(genreId, e.target.value)}
        className={selectClass}
        aria-label="Lọc theo độ tuổi"
      >
        <option value="">Tất cả độ tuổi</option>
        {AGE_RATINGS.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
      {(genreId || ageRating) && (
        <button type="button" onClick={() => onChange('', '')} className="px-2 py-2.5 text-lg text-title hover:underline">
          Xóa bộ lọc
        </button>
      )}
    </div>
  )
}

export default MovieFilterBar
