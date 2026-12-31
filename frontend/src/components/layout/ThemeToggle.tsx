import { useDarkMode } from '../../hooks/useDarkMode'
import { MoonIcon, SunIcon } from '../icons/Icons'

// Nút chuyển giao diện sáng/tối trên header, dùng chung cho trang khách và trang quản trị
function ThemeToggle({ className }: { className: string }) {
  const { dark, toggleDark } = useDarkMode()

  return (
    <button
      type="button"
      onClick={toggleDark}
      aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      title={dark ? 'Giao diện sáng' : 'Giao diện tối'}
      className={`rounded-full p-2 transition ${className}`}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  )
}

export default ThemeToggle
