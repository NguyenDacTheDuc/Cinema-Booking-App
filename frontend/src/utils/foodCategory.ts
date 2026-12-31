import type { FoodCategory } from '../types/food'

// Các nhóm món theo thứ tự hiển thị. icon hiện thay ảnh khi món chưa có ảnh
export const FOOD_CATEGORIES: { value: FoodCategory; label: string; icon: string }[] = [
  { value: 'combo', label: 'Combo', icon: '🍿🥤' },
  { value: 'popcorn', label: 'Bắp rang', icon: '🍿' },
  { value: 'drink', label: 'Nước uống', icon: '🥤' },
  { value: 'snack', label: 'Ăn vặt nóng', icon: '🍟' },
  { value: 'meal', label: 'Món no & bánh', icon: '🍔' },
]

export function getFoodCategory(value: FoodCategory) {
  return FOOD_CATEGORIES.find((item) => item.value === value) ?? FOOD_CATEGORIES[0]
}
