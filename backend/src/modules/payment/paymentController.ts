import { Request, Response } from 'express';
import * as paymentService from './paymentService';
import { sendSuccess } from '../../utils/apiResponse';
import { parseId } from '../../utils/parseId';

export async function getConfig(_req: Request, res: Response) {
  sendSuccess(res, { vnpay: paymentService.isVnpayEnabled() });
}

export async function createPayment(req: Request, res: Response) {
  const paymentUrl = await paymentService.createPaymentUrl(req.user!.userId, parseId(req.params.id), req);
  sendSuccess(res, { paymentUrl }, 201);
}

// VNPay đọc trực tiếp { RspCode, Message } nên không bọc trong { success, data }
export async function vnpayIpn(req: Request, res: Response) {
  res.json(await paymentService.handleIpn(req.query));
}

export async function vnpayReturn(req: Request, res: Response) {
  sendSuccess(res, await paymentService.handleReturn(req.query));
}
