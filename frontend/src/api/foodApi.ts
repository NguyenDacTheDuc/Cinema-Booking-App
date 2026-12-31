import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/api';
import type { Food, FoodInput } from '../types/food';

// Khách hàng: các món đang bán
export async function getFoods(): Promise<Food[]> {
  const res = await axiosClient.get<ApiResponse<Food[]>>('/foods');
  return res.data.data;
}

// Admin: tất cả món, kể cả ngừng bán
export async function getAllFoods(): Promise<Food[]> {
  const res = await axiosClient.get<ApiResponse<Food[]>>('/admin/foods');
  return res.data.data;
}

export async function createFood(input: FoodInput): Promise<Food> {
  const res = await axiosClient.post<ApiResponse<Food>>('/foods', input);
  return res.data.data;
}

export async function updateFood(id: number, input: FoodInput): Promise<Food> {
  const res = await axiosClient.put<ApiResponse<Food>>(`/foods/${id}`, input);
  return res.data.data;
}

export async function deleteFood(id: number): Promise<void> {
  await axiosClient.delete(`/foods/${id}`);
}
