import { Request } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';

// IP thật của khách. Trên Render, request đi qua Cloudflare nên IP thật nằm ở header cf-connecting-ip;
// không có header này (chạy ở máy) thì dùng req.ip.
// ipKeyGenerator gom các địa chỉ IPv6 của cùng một mạng làm một, tránh đổi địa chỉ liên tục để né giới hạn.
export function getClientIp(req: Request): string {
  return ipKeyGenerator(req.get('cf-connecting-ip') ?? req.ip ?? 'unknown');
}
