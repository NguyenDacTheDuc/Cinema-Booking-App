import { Outlet } from 'react-router'
import { useDarkMode } from '../../hooks/useDarkMode'
import Footer from './Footer'
import Header from './Header'

// Khung chung cho các trang khách hàng. <Outlet /> là chỗ nội dung từng trang được hiển thị
function MainLayout() {
  const { dark, toggleDark } = useDarkMode()

  return (
    <div className="flex min-h-screen flex-col">
      <Header dark={dark} onToggleDark={toggleDark} />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

export default MainLayout
