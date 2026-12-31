import { useState } from 'react'
import type { Food } from '../../types/food'
import { getFoodCategory } from '../../utils/foodCategory'

// Ảnh món ăn. Chưa có ảnh (hoặc link ảnh hỏng) thì hiện biểu tượng của nhóm món
function FoodImage({ food, className }: { food: Pick<Food, 'name' | 'category' | 'imageUrl'>; className: string }) {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null)

  if (food.imageUrl && food.imageUrl !== brokenSrc) {
    return (
      <img
        src={food.imageUrl}
        alt={food.name}
        loading="lazy"
        onError={() => setBrokenSrc(food.imageUrl)}
        className={`${className} shrink-0 rounded object-cover`}
      />
    )
  }
  return (
    <span className={`${className} flex shrink-0 items-center justify-center rounded bg-sky/10`} aria-hidden="true">
      {getFoodCategory(food.category).icon}
    </span>
  )
}

export default FoodImage
