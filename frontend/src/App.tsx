import { Navigate, Route, Routes } from 'react-router'
import AdminRoute from './components/auth/AdminRoute'
import PrivateRoute from './components/auth/PrivateRoute'
import ScrollToTop from './components/common/ScrollToTop'
import AccountLayout from './components/layout/AccountLayout'
import AdminLayout from './components/layout/AdminLayout'
import MainLayout from './components/layout/MainLayout'
import BookingManagementPage from './pages/admin/BookingManagementPage'
import CheckInPage from './pages/admin/CheckInPage'
import CinemaManagementPage from './pages/admin/CinemaManagementPage'
import CinemaRoomsPage from './pages/admin/CinemaRoomsPage'
import DashboardPage from './pages/admin/DashboardPage'
import FoodManagementPage from './pages/admin/FoodManagementPage'
import GenreManagementPage from './pages/admin/GenreManagementPage'
import MovieManagementPage from './pages/admin/MovieManagementPage'
import RoomSeatsPage from './pages/admin/RoomSeatsPage'
import SeatTypeManagementPage from './pages/admin/SeatTypeManagementPage'
import ShowtimeManagementPage from './pages/admin/ShowtimeManagementPage'
import UserManagementPage from './pages/admin/UserManagementPage'
import ChangePasswordPage from './pages/account/ChangePasswordPage'
import MyTicketsPage from './pages/account/MyTicketsPage'
import ProfilePage from './pages/account/ProfilePage'
import AboutPage from './pages/AboutPage'
import BookingPage from './pages/BookingPage'
import CheckoutPage from './pages/CheckoutPage'
import FoodMenuPage from './pages/FoodMenuPage'
import ContactPage from './pages/ContactPage'
import ETicketPage from './pages/ETicketPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import MovieDetailPage from './pages/MovieDetailPage'
import NotFoundPage from './pages/NotFoundPage'
import PaymentResultPage from './pages/PaymentResultPage'
import RegisterPage from './pages/RegisterPage'
import ShowtimesPage from './pages/ShowtimesPage'
import TicketPricesPage from './pages/TicketPricesPage'
import PrivacyPolicyPage from './pages/PrivacyPolicyPage'
import TermsPage from './pages/TermsPage'
import BookingGuidePage from './pages/BookingGuidePage'

function App() {
  return (
    <>
      {/* Đổi trang thì tự cuộn lên đầu */}
      <ScrollToTop />
      <Routes>
        {/* Các trang dành cho khách hàng dùng chung header, menu, footer */}
        <Route element={<MainLayout />}>
          {/* index: trang mặc định khi vào http://localhost:5173/ */}
          <Route index element={<HomePage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="movie/:slug" element={<MovieDetailPage />} />
          <Route path="showtimes" element={<ShowtimesPage />} />
          <Route path="showtime/:slug" element={<ShowtimesPage />} />
          <Route path="booking/:showtimeId" element={<BookingPage />} />
          <Route path="foods" element={<FoodMenuPage />} />
          {/* VNPay đưa khách về đây, không cần đăng nhập vì backend kiểm tra chữ ký */}
          <Route path="payment/result" element={<PaymentResultPage />} />
          <Route path="ticket-prices" element={<TicketPricesPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="privacy-policy" element={<PrivacyPolicyPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="booking-guide" element={<BookingGuidePage />} />
          {/* Các trang phải đăng nhập mới vào được: thanh toán, vé điện tử, tài khoản */}
          <Route element={<PrivateRoute />}>
            <Route path="checkout/:showtimeId" element={<CheckoutPage />} />
            <Route path="tickets/:bookingId" element={<ETicketPage />} />
            <Route path="account" element={<AccountLayout />}>
              <Route index element={<Navigate to="tickets" replace />} />
              <Route path="tickets" element={<MyTicketsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="password" element={<ChangePasswordPage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* Các trang quản trị: chỉ admin vào được, dùng khung AdminLayout riêng */}
        <Route element={<AdminRoute />}>
          <Route path="admin" element={<AdminLayout />}>
            {/* Vào /admin thì chuyển sang trang Tổng quan */}
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="users" element={<UserManagementPage />} />
            <Route path="movies" element={<MovieManagementPage />} />
            <Route path="genres" element={<GenreManagementPage />} />
            <Route path="cinemas" element={<CinemaManagementPage />} />
            <Route path="cinemas/:cinemaId" element={<CinemaRoomsPage />} />
            <Route path="cinemas/:cinemaId/rooms/:roomId" element={<RoomSeatsPage />} />
            <Route path="seat-types" element={<SeatTypeManagementPage />} />
            <Route path="showtimes" element={<ShowtimeManagementPage />} />
            <Route path="foods" element={<FoodManagementPage />} />
            <Route path="bookings" element={<BookingManagementPage />} />
            <Route path="check-in" element={<CheckInPage />} />
            {/* Các trang quản lý chưa làm tạm hiện dòng thông báo */}
            <Route path="*" element={<p className="text-lg text-navy/60">Chức năng này đang được xây dựng.</p>} />
          </Route>
        </Route>
      </Routes>
    </>
  )
}

export default App