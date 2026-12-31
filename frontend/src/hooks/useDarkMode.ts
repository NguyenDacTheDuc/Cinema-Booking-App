import { useLayoutEffect, useState } from 'react'

// Trùng với đoạn script trong index.html (đặt sẵn chế độ tối trước khi trang hiện ra, tránh nháy trắng)
const THEME_KEY = 'theme'

// Chế độ sáng/tối của các trang khách hàng, nhớ lựa chọn trên trình duyệt này. Mặc định là sáng.
// Chỉ gọi trong MainLayout: rời sang trang quản trị thì tự về màu sáng.
export function useDarkMode() {
  const [dark, setDark] = useState(() => localStorage.getItem(THEME_KEY) === 'dark')

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    return () => document.documentElement.classList.remove('dark')
  }, [dark])

  function toggleDark() {
    localStorage.setItem(THEME_KEY, dark ? 'light' : 'dark')
    setDark(!dark)
  }

  return { dark, toggleDark }
}
