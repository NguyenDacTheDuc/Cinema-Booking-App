// Cửa sổ đăng nhập Google cho nút tự thiết kế: https://developers.google.com/identity/oauth2/web/guides/use-token-model

// Mã định danh của web với Google (không phải bí mật), phải giống mã ở backend/src/config/constants.ts
export const GOOGLE_CLIENT_ID = '1077528166017-afegqub31t3v9eoq3hf0jjgu8666tc39.apps.googleusercontent.com';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

// Chỉ khai báo những phần dự án dùng tới
interface GoogleOAuth {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    prompt: string;
    callback: (response: { access_token?: string }) => void;
    error_callback: (error: { type: string }) => void;
  }) => { requestAccessToken: () => void };
}

declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth } };
  }
}

let loading: Promise<GoogleOAuth> | null = null;

// Tải script của Google, chỉ tải một lần dù mở trang đăng nhập nhiều lần
export function loadGoogle(): Promise<GoogleOAuth> {
  loading ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.google ? resolve(window.google.accounts.oauth2) : reject(new Error('Không tải được Google')));
    script.onerror = () => reject(new Error('Không tải được Google'));
    document.head.appendChild(script);
  }).catch((err) => {
    loading = null; // lần sau được thử tải lại
    throw err;
  });
  return loading;
}

// Mở cửa sổ chọn tài khoản Google. Trả về mã đăng nhập, hoặc null nếu khách đóng cửa sổ hay không đồng ý
export function requestGoogleToken(google: GoogleOAuth): Promise<string | null> {
  return new Promise((resolve, reject) => {
    google
      .initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: 'openid email profile',
        prompt: 'select_account', // luôn cho chọn tài khoản, phòng khi dùng chung máy
        callback: (response) => resolve(response.access_token ?? null),
        error_callback: (error) =>
          error.type === 'popup_closed' ? resolve(null) : reject(new Error('Trình duyệt đã chặn cửa sổ Google')),
      })
      .requestAccessToken();
  });
}
