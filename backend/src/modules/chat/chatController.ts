import { Request, Response } from 'express';
import * as chatService from './chatService';
import { sendSuccess } from '../../utils/apiResponse';

export async function getConfig(req: Request, res: Response) {
  sendSuccess(res, await chatService.getConfig(req.user?.userId ?? null));
}

export async function sendMessage(req: Request, res: Response) {
  sendSuccess(res, await chatService.answer(req.user!.userId, req.body));
}
