import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { getErrorMessage } from '../../api/axiosClient'
import { createFood, deleteFood, getAllFoods, updateFood } from '../../api/foodApi'
import Modal from '../../components/admin/Modal'
import Pagination from '../../components/common/Pagination'
import FoodImage from '../../components/food/FoodImage'
import { useFetch } from '../../hooks/useFetch'
import { usePagination } from '../../hooks/usePagination'
import type { Food } from '../../types/food'
import { FOOD_CATEGORIES, getFoodCategory } from '../../utils/foodCategory'
import { formatMoney } from '../../utils/format'

const PAGE_SIZE = 10

// ======================= Form thêm / sửa =======================

const foodSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên món').max(100, 'Tên món tối đa 100 ký tự'),
  category: z.enum(['combo', 'popcorn', 'drink', 'snack', 'meal']),
  // Ô giá để trống thì giá trị là NaN, zod báo "Vui lòng nhập giá bán"
  price: z
    .number('Vui lòng nhập giá bán')
    .int('Giá bán phải là số nguyên')
    .positive('Giá bán phải lớn hơn 0')
    .max(10_000_000, 'Giá bán tối đa 10.000.000 ₫'),
  description: z.string().trim().max(300, 'Mô tả tối đa 300 ký tự'),
  imageUrl: z
    .string()
    .trim()
    .max(500, 'Link ảnh quá dài')
    .refine((value) => value === '' || /^https?:\/\/\S+$/.test(value), 'Link ảnh phải bắt đầu bằng http:// hoặc https://'),
  status: z.enum(['active', 'inactive']),
})

type FoodForm = z.infer<typeof foodSchema>

interface FoodFormModalProps {
  food: Food | null // null: thêm mới, có giá trị: sửa món đó
  onClose: () => void
  onSaved: () => void
}

const inputClass =
  'w-full rounded border border-gray-300 bg-white px-4 py-2.5 text-lg focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/40'

function FoodFormModal({ food, onClose, onSaved }: FoodFormModalProps) {
  const isEditing = food !== null
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FoodForm>({
    resolver: zodResolver(foodSchema),
    defaultValues: food
      ? {
          name: food.name,
          category: food.category,
          price: Number(food.price),
          description: food.description ?? '',
          imageUrl: food.imageUrl ?? '',
          status: food.status,
        }
      : { name: '', category: 'combo', description: '', imageUrl: '', status: 'active' },
  })

  async function onSubmit(data: FoodForm) {
    setServerError(null)
    try {
      if (isEditing) {
        await updateFood(food.id, data)
      } else {
        await createFood(data)
      }
      onSaved()
    } catch (err) {
      setServerError(getErrorMessage(err))
    }
  }

  return (
    <Modal title={isEditing ? 'Sửa món' : 'Thêm món'} onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <div>
          <label htmlFor="food-name" className="mb-1 block font-semibold">
            Tên món
          </label>
          <input id="food-name" type="text" autoFocus {...register('name')} className={inputClass} />
          {errors.name && <p className="mt-1 text-red-600">{errors.name.message}</p>}
        </div>

        <div>
          <label htmlFor="food-category" className="mb-1 block font-semibold">
            Nhóm món
          </label>
          <select id="food-category" {...register('category')} className={inputClass}>
            {FOOD_CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="food-price" className="mb-1 block font-semibold">
            Giá bán (₫)
          </label>
          <input
            id="food-price"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            {...register('price', { valueAsNumber: true })}
            className={inputClass}
          />
          {errors.price && <p className="mt-1 text-red-600">{errors.price.message}</p>}
          {isEditing && (
            <p className="mt-1 text-sm text-navy/60">Đổi giá chỉ áp dụng cho đơn sau này, đơn đã mua giữ nguyên giá cũ.</p>
          )}
        </div>

        <div>
          <label htmlFor="food-description" className="mb-1 block font-semibold">
            Mô tả (không bắt buộc)
          </label>
          <input id="food-description" type="text" {...register('description')} className={inputClass} />
          {errors.description && <p className="mt-1 text-red-600">{errors.description.message}</p>}
        </div>

        <div>
          <label htmlFor="food-image" className="mb-1 block font-semibold">
            Link ảnh (không bắt buộc)
          </label>
          <input id="food-image" type="url" placeholder="https://..." {...register('imageUrl')} className={inputClass} />
          {errors.imageUrl && <p className="mt-1 text-red-600">{errors.imageUrl.message}</p>}
        </div>

        <div>
          <label htmlFor="food-status" className="mb-1 block font-semibold">
            Trạng thái
          </label>
          <select id="food-status" {...register('status')} className={inputClass}>
            <option value="active">Đang bán</option>
            <option value="inactive">Ngừng bán</option>
          </select>
        </div>

        {serverError && <p className="text-red-600">{serverError}</p>}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="rounded border border-gray-300 px-5 py-2 hover:bg-gray-100">
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-title px-5 py-2 font-semibold text-white transition hover:bg-navy disabled:opacity-60"
          >
            {isSubmitting ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Thêm'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ======================= Trang quản lý món =======================

function FoodManagementPage() {
  // Tăng số này để tải lại danh sách sau khi thêm, sửa, xóa
  const [reloadKey, setReloadKey] = useState(0)
  const { data: foods, loading, error } = useFetch(() => getAllFoods(), [reloadKey])

  // undefined: form đang đóng; null: đang thêm mới; có giá trị: đang sửa món đó
  const [formFood, setFormFood] = useState<Food | null | undefined>(undefined)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  function openForm(food: Food | null) {
    setActionError(null)
    setFormFood(food)
  }

  // Lưu xong: đóng form và tải lại bảng (không hiện thông báo, nhìn bảng là thấy thay đổi)
  function handleSaved() {
    setFormFood(undefined)
    setReloadKey((key) => key + 1)
  }

  async function handleDelete(food: Food) {
    if (!window.confirm(`Xóa món "${food.name}"?`)) return

    setActionError(null)
    setDeletingId(food.id)
    try {
      await deleteFood(food.id)
      setReloadKey((key) => key + 1)
    } catch (err) {
      setActionError(getErrorMessage(err))
    } finally {
      setDeletingId(null)
    }
  }

  const rows = foods ?? []
  const { pageRows, start, pagination } = usePagination(rows, PAGE_SIZE)

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Quản lý bắp nước</h1>
          <p className="mt-2 text-lg text-navy/70">Khách chọn món ở bước thanh toán vé. Món ngừng bán thì khách không thấy.</p>
        </div>
        <button
          type="button"
          onClick={() => openForm(null)}
          className="rounded bg-title px-5 py-2.5 text-lg font-semibold text-white transition hover:bg-navy"
        >
          + Thêm món
        </button>
      </div>

      {/* Chỉ báo lỗi (ví dụ xóa món đã có người mua); thành công thì không hiện gì */}
      {actionError && <p className="mt-4 rounded bg-red-50 px-4 py-3 text-red-600">{actionError}</p>}

      <div className="mt-6 overflow-x-auto rounded bg-white shadow-sm">
        {/* Chỉ hiện "Đang tải" lần đầu; khi tải lại vẫn giữ bảng cũ cho khỏi nháy */}
        {loading && !foods && <p className="p-6 text-lg text-navy/60">Đang tải...</p>}
        {!loading && error && <p className="p-6 text-lg text-red-600">{error}</p>}
        {foods && rows.length === 0 && <p className="p-6 text-lg text-navy/60">Chưa có món nào.</p>}

        {rows.length > 0 && (
          <table className="w-full min-w-[800px] text-left">
            <thead className="bg-navy text-white">
              <tr>
                <th className="px-4 py-3 font-semibold">STT</th>
                <th className="px-4 py-3 font-semibold">Món</th>
                <th className="px-4 py-3 font-semibold">Nhóm</th>
                <th className="px-4 py-3 text-right font-semibold">Giá bán</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 text-center font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((food, index) => {
                const isActive = food.status === 'active'
                return (
                  <tr key={food.id} className="border-t border-gray-200 hover:bg-cream">
                    <td className="px-4 py-3">{start + index + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <FoodImage food={food} className="size-14 text-xl" />
                        <div>
                          <p className="font-semibold">{food.name}</p>
                          {food.description && <p className="text-sm text-navy/60">{food.description}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{getFoodCategory(food.category).label}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{formatMoney(food.price)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold ${
                          isActive ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        {isActive ? 'Đang bán' : 'Ngừng bán'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => openForm(food)}
                          className="rounded border border-title px-4 py-1.5 text-title transition hover:bg-title hover:text-white"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(food)}
                          disabled={deletingId === food.id}
                          className="rounded border border-red-500 px-4 py-1.5 text-red-600 transition hover:bg-red-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-red-600"
                        >
                          {deletingId === food.id ? 'Đang xóa...' : 'Xóa'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <Pagination {...pagination} />

      {formFood !== undefined && (
        <FoodFormModal food={formFood} onClose={() => setFormFood(undefined)} onSaved={handleSaved} />
      )}
    </div>
  )
}

export default FoodManagementPage