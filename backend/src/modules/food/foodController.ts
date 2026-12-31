import { Request, Response } from 'express';
import * as foodService from './foodService';
import { sendSuccess } from '../../utils/apiResponse';
import { parseId } from '../../utils/parseId';

export async function getActiveFoods(_req: Request, res: Response) {
  const foods = await foodService.getActiveFoods();
  sendSuccess(res, foods);
}

export async function getAllFoods(_req: Request, res: Response) {
  const foods = await foodService.getAllFoods();
  sendSuccess(res, foods);
}

export async function createFood(req: Request, res: Response) {
  const food = await foodService.createFood(req.body);
  sendSuccess(res, food, 201);
}

export async function updateFood(req: Request, res: Response) {
  const id = parseId(req.params.id);
  const food = await foodService.updateFood(id, req.body);
  sendSuccess(res, food);
}

export async function deleteFood(req: Request, res: Response) {
  const id = parseId(req.params.id);
  await foodService.deleteFood(id);
  sendSuccess(res, { message: 'Xóa món thành công' });
}
