import { useState, type ReactNode } from 'react'
import type { Food, FoodCategory } from '../../types/food'
import { FOOD_CATEGORIES } from '../../utils/foodCategory'
import { formatMoney } from '../../utils/format'
import FoodImage from './FoodImage'

interface FoodMenuProps {
  foods: Food[]
  renderAction?: (food: Food) => ReactNode // phần bên phải giá, ví dụ nút tăng giảm số lượng
}

// Thực đơn chia theo nhóm, dùng cho trang Bắp nước và bước thanh toán
function FoodMenu({ foods, renderAction }: FoodMenuProps) {
  // Nhóm nào không có món đang bán thì ẩn
  const categories = FOOD_CATEGORIES.filter((item) => foods.some((food) => food.category === item.value))
  const [selected, setSelected] = useState<FoodCategory | null>(null)
  const active = categories.find((item) => item.value === selected)?.value ?? categories[0]?.value

  if (categories.length === 0) return <p className="text-navy/60">Hiện chưa có món nào.</p>

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {categories.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setSelected(item.value)}
            aria-pressed={item.value === active}
            className={`rounded-full border px-4 py-1.5 font-semibold transition ${
              item.value === active ? 'border-title bg-title text-white' : 'border-gray-300 bg-white hover:border-title hover:text-title'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {foods
          .filter((food) => food.category === active)
          .map((food) => (
            <li key={food.id} className="flex gap-4 rounded-lg border border-gray-200 bg-white p-3">
              <FoodImage food={food} className="size-20 text-3xl" />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="font-bold">{food.name}</p>
                {food.description && <p className="text-sm text-navy/60">{food.description}</p>}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span className="font-semibold text-title">{formatMoney(food.price)}</span>
                  {renderAction?.(food)}
                </div>
              </div>
            </li>
          ))}
      </ul>
    </div>
  )
}

export default FoodMenu
