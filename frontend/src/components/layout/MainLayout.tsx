import { Outlet } from 'react-router'
import { useAuth } from '../../hooks/useAuth'
import ChatWidget from '../chat/ChatWidget'
import Footer from './Footer'
import Header from './Header'

// Khung chung cho các trang khách hàng. <Outlet /> là chỗ nội dung từng trang được hiển thị
function MainLayout() {
  const { user, loading } = useAuth()

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      {/* key: đăng nhập, đăng xuất hoặc đổi tài khoản thì bắt đầu cuộc trò chuyện mới */}
      {!loading && <ChatWidget key={user?.id ?? 'guest'} user={user} />}
    </div>
  )
}

export default MainLayout
