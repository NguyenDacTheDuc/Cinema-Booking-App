import { Router } from 'express';
import * as foodController from './foodController';
import { authenticate } from '../../middlewares/authenticate';
import { requireAdmin } from '../../middlewares/authorization';
import { validate } from '../../middlewares/validate';
import { createFoodSchema, updateFoodSchema } from './foodValidator';

// Router này được gắn tại /api trong app.ts (vì có cả route /admin/...)
const router = Router();

router.get('/foods', foodController.getActiveFoods);
router.get('/admin/foods', authenticate, requireAdmin, foodController.getAllFoods);
router.post('/foods', authenticate, requireAdmin, validate(createFoodSchema), foodController.createFood);
router.put('/foods/:id', authenticate, requireAdmin, validate(updateFoodSchema), foodController.updateFood);
router.delete('/foods/:id', authenticate, requireAdmin, foodController.deleteFood);

export default router;
