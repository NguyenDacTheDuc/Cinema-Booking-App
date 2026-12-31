export type FoodCategory = 'combo' | 'popcorn' | 'drink' | 'snack' | 'meal';

export interface Food {
  id: number;
  name: string;
  category: FoodCategory;
  description: string | null;
  price: string; // Decimal nên là chuỗi
  imageUrl: string | null;
  status: 'active' | 'inactive';
}

// Dữ liệu admin gửi lên khi thêm/sửa món
export interface FoodInput {
  name: string;
  category: FoodCategory;
  description: string;
  price: number;
  imageUrl: string;
  status: 'active' | 'inactive';
}
