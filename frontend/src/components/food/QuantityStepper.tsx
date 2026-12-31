// Khớp với MAX_FOOD_QUANTITY ở backend
const MAX_QUANTITY = 10

interface QuantityStepperProps {
  name: string
  quantity: number
  onChange: (quantity: number) => void
}

const buttonClass =
  'size-9 rounded border border-title text-xl leading-none text-title transition enabled:hover:bg-title enabled:hover:text-white disabled:cursor-not-allowed disabled:opacity-40'

// Nút giảm, số lượng, nút tăng
function QuantityStepper({ name, quantity, onChange }: QuantityStepperProps) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        disabled={quantity <= 0}
        aria-label={`Bớt ${name}`}
        className={buttonClass}
      >
        −
      </button>
      <span className="w-6 text-center font-semibold tabular-nums">{quantity}</span>
      <button
        type="button"
        onClick={() => onChange(quantity + 1)}
        disabled={quantity >= MAX_QUANTITY}
        aria-label={`Thêm ${name}`}
        className={buttonClass}
      >
        +
      </button>
    </div>
  )
}

export default QuantityStepper
