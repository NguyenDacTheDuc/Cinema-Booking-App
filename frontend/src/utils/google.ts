// Nút đăng nhập Google (Google Identity Services): https://developers.google.com/identity/gsi/web

// Mã định danh của web với Google (không phải bí mật), phải giống mã ở backend/src/config/constants.ts
export const GOOGLE_CLIENT_ID = '1077528166017-afegqub31t3v9eoq3hf0jjgu8666tc39.apps.googleusercontent.com';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

// Chỉ khai báo những phần dự án dùng tới
interface GoogleAccountsId {
  initialize: (config: { client_id: string; callback: (response: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

let loading: Promise<GoogleAccountsId> | null = null;

// Tải script của Google, chỉ tải một lần dù mở trang đăng nhập nhiều lần
export function loadGoogle(): Promise<GoogleAccountsId> {
  loading ??= new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error('Không tải được Google')));
    script.onerror = () => reject(new Error('Không tải được Google'));
    document.head.appendChild(script);
  }).catch((err) => {
    loading = null; // lần mở trang sau được thử tải lại
    throw err;
  });
  return loading;
}
