import { useState } from 'react'

interface RatingStarsProps {
  value: number // số sao đã chấm, 0 là chưa chấm
  disabled: boolean
  onRate: (stars: number) => void
}

// 5 ngôi sao để chấm điểm phim: rê chuột để xem trước, bấm để chấm
function RatingStars({ value, disabled, onRate }: RatingStarsProps) {
  const [hovered, setHovered] = useState(0)
  const shown = hovered || value

  return (
    <div className="flex" onMouseLeave={() => setHovered(0)}>
      {[1, 2, 3, 4, 5].map((stars) => (
        <button
          key={stars}
          type="button"
          disabled={disabled}
          onMouseEnter={() => setHovered(stars)}
          onClick={() => onRate(stars)}
          aria-label={`${stars} sao`}
          aria-pressed={stars === value}
          className={`px-0.5 text-3xl leading-none transition disabled:opacity-50 ${
            stars <= shown ? 'text-amber-400' : 'text-gray-300'
          }`}
        >
          ★
        </button>
      ))}
    </div>
  )
}

export default RatingStars
