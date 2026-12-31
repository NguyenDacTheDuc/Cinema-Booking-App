import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { AppError } from './appError';

const DEFAULT_VNPAY_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const DEFAULT_VNPAY_API_URL = 'https://sandbox.vnpayment.vn/merchant_webapi/api/transaction';
const API_TIMEOUT_MS = 15_000;
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

interface VnpayConfig {
  tmnCode: string;
  hashSecret: string;
  url: string;
  apiUrl: string; // API hoàn tiền
}

// null: chưa cấu hình VNPay
export function getVnpayConfig(): VnpayConfig | null {
  const tmnCode = process.env.VNPAY_TMN_CODE?.trim();
  const hashSecret = process.env.VNPAY_HASH_SECRET?.trim();
  if (!tmnCode || !hashSecret) return null;
  return {
    tmnCode,
    hashSecret,
    url: process.env.VNPAY_URL?.trim() || DEFAULT_VNPAY_URL,
    apiUrl: process.env.VNPAY_API_URL?.trim() || DEFAULT_VNPAY_API_URL,
  };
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
  createdAt: Date;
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
    vnp_CreateDate: formatVnpayDate(request.createdAt),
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

// ======================= Hoàn tiền =======================

interface RefundRequest {
  txnRef: string;
  transactionNo: string; // mã giao dịch bên VNPay
  amount: number; // đồng
  createdAt: Date; // giờ tạo giao dịch thanh toán, đúng bằng giờ đã gửi lúc thanh toán
}

const REFUND_ERRORS: Record<string, string> = {
  '02': 'mã website không hợp lệ',
  '03': 'dữ liệu sai định dạng',
  '91': 'không tìm thấy giao dịch cần hoàn',
  '94': 'giao dịch này đã được gửi yêu cầu hoàn trước đó, VNPay đang xử lý',
  '95': 'giao dịch gốc không thành công bên VNPay',
  '97': 'chữ ký không hợp lệ',
};

// API hoàn tiền ký khác với lúc thanh toán: nối các giá trị theo thứ tự quy định bằng dấu |
export function signVnpayApi(values: unknown[], hashSecret: string): string {
  return createHmac('sha512', hashSecret).update(values.map((value) => value ?? '').join('|'), 'utf8').digest('hex');
}

const REFUND_RESPONSE_FIELDS = [
  'vnp_ResponseId', 'vnp_Command', 'vnp_ResponseCode', 'vnp_Message', 'vnp_TmnCode', 'vnp_TxnRef', 'vnp_Amount',
  'vnp_BankCode', 'vnp_PayDate', 'vnp_TransactionNo', 'vnp_TransactionType', 'vnp_TransactionStatus', 'vnp_OrderInfo',
];

// Yêu cầu VNPay hoàn toàn bộ 1 giao dịch. Trả về mã giao dịch hoàn tiền, báo lỗi nếu VNPay không nhận.
export async function requestVnpayRefund(config: VnpayConfig, request: RefundRequest): Promise<string | null> {
  const params = {
    vnp_RequestId: randomUUID().replace(/-/g, ''),
    vnp_Version: '2.1.0',
    vnp_Command: 'refund',
    vnp_TmnCode: config.tmnCode,
    vnp_TransactionType: '02', // hoàn toàn bộ
    vnp_TxnRef: request.txnRef,
    vnp_Amount: String(Math.round(request.amount * 100)),
    vnp_TransactionNo: request.transactionNo,
    vnp_TransactionDate: formatVnpayDate(request.createdAt),
    vnp_CreateBy: 'admin',
    vnp_CreateDate: formatVnpayDate(new Date()),
    vnp_IpAddr: '127.0.0.1',
    vnp_OrderInfo: `Hoan tien giao dich ${request.txnRef}`,
  };
  // Thứ tự các trường ở trên cũng là thứ tự ký
  const vnp_SecureHash = signVnpayApi(Object.values(params), config.hashSecret);

  const startedAt = Date.now();
  let reply = 'không có trả lời'; // để biết VNPay trả gì khi không đọc được
  let data: Record<string, unknown>;
  try {
    const res = await fetch(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, vnp_SecureHash }),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    const text = await res.text();
    reply = `HTTP ${res.status}: ${text.slice(0, 200)}`;
    data = JSON.parse(text) as Record<string, unknown>;
  } catch (err) {
    const { message, cause } = err as Error & { cause?: { code?: string } };
    console.error(`Không gọi được API hoàn tiền của VNPay sau ${Date.now() - startedAt} ms: ${message} (${cause?.code ?? 'không có mã'}), ${reply}`);
    throw new AppError('Không nhận được trả lời của VNPay. Hãy kiểm tra giao dịch trên trang quản trị VNPay trước khi thử lại', 502);
  }

  const code = String(data.vnp_ResponseCode ?? '');
  if (code !== '00') {
    console.error(`VNPay từ chối hoàn tiền ${request.txnRef}: mã ${code}, ${String(data.vnp_Message ?? '')}`);
    throw new AppError(`VNPay chưa hoàn được tiền: ${REFUND_ERRORS[code] ?? 'lỗi không xác định'} (mã ${code || 'trống'})`, 502);
  }

  const expected = signVnpayApi(REFUND_RESPONSE_FIELDS.map((field) => data[field]), config.hashSecret);
  if (String(data.vnp_SecureHash ?? '').toLowerCase() !== expected || data.vnp_TxnRef !== request.txnRef) {
    throw new AppError('Trả lời của VNPay không xác thực được. Hãy kiểm tra giao dịch trên trang quản trị VNPay', 502);
  }
  // 02: giao dịch lỗi, 09: ngân hàng từ chối hoàn
  if (data.vnp_TransactionStatus === '02' || data.vnp_TransactionStatus === '09') {
    throw new AppError('Yêu cầu hoàn tiền bị từ chối, vui lòng hoàn tiền thủ công', 502);
  }
  return data.vnp_TransactionNo ? String(data.vnp_TransactionNo).slice(0, 30) : null;
}
