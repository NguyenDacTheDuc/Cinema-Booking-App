import { randomUUID } from 'crypto';
import { CODE_VALID_MINUTES } from '../config/constants';
import { AppError } from './appError';

// Gửi bằng Gmail của rạp qua Gmail API (HTTPS) thay vì SMTP, vì gói miễn phí của Render chặn các cổng SMTP
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const SENDER_NAME = 'Thiên Trường Cinema';
const TIMEOUT_MS = 10_000;

interface GmailConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  from: string;
}

// Thiếu bất kỳ biến nào thì coi như chưa cài
function getGmailConfig(): GmailConfig | null {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  const from = process.env.EMAIL_FROM;
  if (!clientId || !clientSecret || !refreshToken || !from) return null;
  return { clientId, clientSecret, refreshToken, from };
}

async function postToGoogle(url: string, headers: Record<string, string>, body: string | URLSearchParams) {
  const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Google trả lỗi ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

// Refresh token dùng lâu dài, đổi lấy access token (dùng được khoảng 1 giờ) mỗi lần gửi
async function getAccessToken(config: GmailConfig): Promise<string> {
  const res = await postToGoogle(
    TOKEN_URL,
    {},
    new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    }),
  );
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

// Tiêu đề thư chỉ được chứa ký tự ASCII nên chữ có dấu phải mã hóa
function encodeHeader(text: string): string {
  return `=?UTF-8?B?${Buffer.from(text).toString('base64')}?=`;
}

// Ảnh nằm trong thư, HTML dùng bằng <img src="cid:contentId">
export interface InlineImage {
  contentId: string;
  filename: string;
  png: Buffer;
}

// Mỗi dòng base64 trong email không được dài quá 76 ký tự
function toBase64Lines(data: Buffer): string {
  return data.toString('base64').replace(/.{76}/g, '$&\r\n');
}

// Ghép email theo định dạng chuẩn (MIME) mà Gmail API yêu cầu
function buildMessage(from: string, to: string, subject: string, html: string, image?: InlineImage): string {
  const headers = [
    `From: ${encodeHeader(SENDER_NAME)} <${from}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
  ];
  const htmlPart = [
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    toBase64Lines(Buffer.from(html)),
  ];
  const boundary = `cinema-${randomUUID()}`;
  const message = image
    ? [
        ...headers,
        `Content-Type: multipart/related; boundary="${boundary}"`,
        '',
        `--${boundary}`,
        ...htmlPart,
        `--${boundary}`,
        `Content-Type: image/png; name="${image.filename}"`,
        'Content-Transfer-Encoding: base64',
        `Content-ID: <${image.contentId}>`,
        `Content-Disposition: inline; filename="${image.filename}"`,
        '',
        toBase64Lines(image.png),
        `--${boundary}--`,
      ]
    : [...headers, ...htmlPart];
  return Buffer.from(message.join('\r\n')).toString('base64url');
}

async function sendWithGmail(config: GmailConfig, to: string, subject: string, html: string, image?: InlineImage) {
  const accessToken = await getAccessToken(config);
  await postToGoogle(
    SEND_URL,
    { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    JSON.stringify({ raw: buildMessage(config.from, to, subject, html, image) }),
  );
}

// Gửi 1 thư bất kỳ. Chưa cài Gmail thì chỉ ghi ra terminal là đã bỏ qua.
export async function sendEmail(to: string, subject: string, html: string, image?: InlineImage) {
  const config = getGmailConfig();
  if (!config) {
    console.log(`[Chưa cài gửi email] Bỏ qua thư: ${subject}`);
    return;
  }
  await sendWithGmail(config, to, subject, html, image);
}

// Nội dung thư theo mục đích gửi mã
const PURPOSES = {
  register: { action: 'đăng ký tài khoản', ignore: 'Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.' },
  reset: {
    action: 'khôi phục mật khẩu',
    ignore: 'Nếu bạn không yêu cầu, hãy bỏ qua email này. Mật khẩu của bạn vẫn được giữ nguyên.',
  },
};

export async function sendVerificationCode(email: string, code: string, purpose: keyof typeof PURPOSES) {
  const { action, ignore } = PURPOSES[purpose];
  const config = getGmailConfig();

  if (!config) {
    // Chạy ở máy mà chưa cài Gmail: in mã ra terminal để vẫn thử được.
    // Trên web thật thì báo lỗi, không bao giờ ghi mã ra log.
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[Chưa cài gửi email] Mã xác nhận của ${email}: ${code}`);
      return;
    }
    console.error('Thiếu biến GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN hoặc EMAIL_FROM nên không gửi được email');
    throw new AppError('Chưa gửi được email xác nhận, vui lòng thử lại sau', 503);
  }

  const html = `
    <div style="font-family:Arial,sans-serif;font-size:16px;color:#1c2b4a">
      <p>Mã xác nhận ${action} ${SENDER_NAME} của bạn là:</p>
      <p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p>
      <p>Mã có hiệu lực trong ${CODE_VALID_MINUTES} phút. Không chia sẻ mã này cho bất kỳ ai.</p>
      <p>${ignore}</p>
    </div>`;

  try {
    await sendWithGmail(config, email, `${code} là mã xác nhận của bạn`, html);
  } catch (err) {
    console.error('Không gửi được email:', err instanceof Error ? err.message : 'không rõ');
    throw new AppError('Chưa gửi được email xác nhận, vui lòng thử lại sau', 503);
  }
}
