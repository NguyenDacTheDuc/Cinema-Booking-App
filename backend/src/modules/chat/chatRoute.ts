import { Router } from 'express';
import * as chatController from './chatController';
import { authenticate } from '../../middlewares/authenticate';
import { chatRateLimit } from '../../middlewares/chatRateLimit';
import { optionalAuthenticate } from '../../middlewares/optionalAuthenticate';
import { validate } from '../../middlewares/validate';
import { chatSchema } from './chatValidator';

const router = Router();

router.get('/chat/config', optionalAuthenticate, chatController.getConfig);
router.post('/chat', authenticate, validate(chatSchema), chatRateLimit, chatController.sendMessage);

export default router;
