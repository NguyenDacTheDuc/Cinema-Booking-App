import { Link } from 'react-router'
import { getFoods } from '../api/foodApi'
import FoodMenu from '../components/food/FoodMenu'
import { useFetch } from '../hooks/useFetch'

// Thực đơn bắp nước cho khách xem trước, mua thì chọn ở bước thanh toán vé
function FoodMenuPage() {
  const { data: foods, loading, error } = useFetch(() => getFoods(), [])

  return (
    <div>
      <section className="bg-navy-pattern">
        <div className="mx-auto max-w-7xl px-4 py-12 text-center text-white md:py-14">
          <p className="text-lg font-semibold uppercase tracking-[0.3em] text-sky">Cinema Booking</p>
          <h1 className="mt-3 text-4xl font-bold md:text-5xl">Bắp nước</h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-white/80">
            Chọn món ngay ở bước thanh toán vé, rồi nhận tại quầy bằng mã đặt vé.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-4 py-10">
        {loading && <p className="text-lg text-navy/60">Đang tải...</p>}
        {!loading && error && <p className="text-lg text-red-600">{error}</p>}
        {foods && <FoodMenu foods={foods} />}
        <div className="mt-10 text-center">
          <Link
            to="/showtimes"
            className="inline-block rounded bg-title px-8 py-3 text-lg font-semibold text-white transition hover:bg-navy"
          >
            Đặt vé ngay
          </Link>
        </div>
      </div>
    </div>
  )
}

export default FoodMenuPage
