import { createHmac, timingSafeEqual } from 'crypto';

const DEFAULT_VNPAY_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

interface VnpayConfig {
  tmnCode: string;
  hashSecret: string;
  url: string;
}

// null: chưa cấu hình VNPay
export function getVnpayConfig(): VnpayConfig | null {
  const tmnCode = process.env.VNPAY_TMN_CODE?.trim();
  const hashSecret = process.env.VNPAY_HASH_SECRET?.trim();
  if (!tmnCode || !hashSecret) return null;
  return { tmnCode, hashSecret, url: process.env.VNPAY_URL?.trim() || DEFAULT_VNPAY_URL };
}

// Mã hóa giá trị giống hàm urlencode trong code mẫu của VNPay (dấu cách thành "+")
function encode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+');
}

// Ghép tham số theo thứ tự tên tăng dần: đây là chuỗi được ký, cũng là chuỗi đặt trên URL
function toQuery(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map((key) => `${encode(key)}=${encode(params[key]!)}`)
    .join('&');
}

// Chữ ký HMAC-SHA512 bằng chuỗi bí mật chỉ web và VNPay biết
export function signVnpayParams(params: Record<string, string>, hashSecret: string): string {
  return createHmac('sha512', hashSecret).update(toQuery(params), 'utf8').digest('hex');
}

// Date -> "20261231153000" theo giờ Việt Nam
function formatVnpayDate(value: Date): string {
  return new Date(value.getTime() + VIETNAM_OFFSET_MS).toISOString().replace(/\D/g, '').slice(0, 14);
}

interface PaymentRequest {
  txnRef: string;
  amount: number; // đồng
  orderInfo: string; // tiếng Việt không dấu, không ký tự đặc biệt
  returnUrl: string;
  ipAddress: string;
  expiresAt: Date;
}

// Địa chỉ trang thanh toán của VNPay cho 1 giao dịch
export function buildVnpayUrl(config: VnpayConfig, request: PaymentRequest): string {
  const params: Record<string, string> = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: config.tmnCode,
    vnp_Amount: String(Math.round(request.amount * 100)), // VNPay quy định số tiền nhân 100
    vnp_CurrCode: 'VND',
    vnp_TxnRef: request.txnRef,
    vnp_OrderInfo: request.orderInfo,
    vnp_OrderType: 'other',
    vnp_Locale: 'vn',
    vnp_ReturnUrl: request.returnUrl,
    vnp_IpAddr: request.ipAddress,
    vnp_CreateDate: formatVnpayDate(new Date()),
    vnp_ExpireDate: formatVnpayDate(request.expiresAt),
  };
  return `${config.url}?${toQuery(params)}&vnp_SecureHash=${signVnpayParams(params, config.hashSecret)}`;
}

// Kiểm tra chữ ký của kết quả VNPay gửi về. Trả về các tham số đã xác thực, null nếu chữ ký sai (bị sửa hoặc giả mạo)
export function verifyVnpayParams(query: Record<string, unknown>, hashSecret: string): Record<string, string> | null {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (!key.startsWith('vnp_') || key === 'vnp_SecureHash' || key === 'vnp_SecureHashType') continue;
    if (typeof value !== 'string') return null;
    params[key] = value;
  }
  const received = query.vnp_SecureHash;
  if (typeof received !== 'string') return null;

  const expected = Buffer.from(signVnpayParams(params, hashSecret));
  const actual = Buffer.from(received.toLowerCase());
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? params : null;
}
