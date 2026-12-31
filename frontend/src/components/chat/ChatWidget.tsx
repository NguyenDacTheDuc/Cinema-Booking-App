import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { getErrorMessage } from '../../api/axiosClient'
import { getChatConfig, sendChatMessage } from '../../api/chatApi'
import { useFetch } from '../../hooks/useFetch'
import type { User } from '../../types/auth'
import type { ChatMessage } from '../../types/chat'
import { ChatIcon } from '../icons/Icons'
import ChatText from './ChatText'

// Đang chọn ghế, thanh toán, đăng nhập hoặc đăng ký: ẩn trợ lý để không che nút bấm
const HIDDEN_ON = ['/booking/', '/checkout/', '/login', '/register', '/forgot-password']

const SUGGESTIONS = [
  'Tối nay có suất chiếu nào còn ghế?',
  'Phim nào đang được đánh giá cao?',
  'Đi 2 người nên mua combo nào?',
  'Muốn hủy vé thì làm thế nào?',
]

// Màn hình nhỏ hơn mức "sm" của Tailwind: khung chat chiếm gần hết màn hình
const isPhone = () => window.innerWidth < 640

// Trợ lý AI ở góc dưới bên phải. Chỉ khách đã đăng nhập mới hỏi được.
// Nội dung trò chuyện chỉ nằm trong bộ nhớ của trang, tải lại trang là mất
function ChatWidget({ user }: { user: User | null }) {
  const { pathname } = useLocation()
  const { data: config } = useFetch(() => getChatConfig(), [])
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [usedRemaining, setUsedRemaining] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Có tin nhắn mới thì cuộn xuống cuối
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, sending, error, open])

  useEffect(() => {
    if (!open) return
    if (!isPhone()) inputRef.current?.focus() // trên điện thoại thì không, vì bàn phím sẽ che khung chat
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open])

  if (!config?.enabled || HIDDEN_ON.some((path) => pathname.startsWith(path))) return null

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Mở trợ lý AI"
        className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-full bg-title p-3.5 text-lg font-semibold text-white shadow-lg transition hover:bg-navy sm:right-6 sm:bottom-6 sm:px-5 sm:py-3"
      >
        <ChatIcon className="size-7" />
        <span className="hidden sm:inline">Trợ lý AI</span>
      </button>
    )
  }

  async function send(text: string) {
    const question = text.trim()
    if (!question || sending) return
    const history = messages
    const asked: ChatMessage[] = [...history, { role: 'user', content: question }]
    setMessages(asked)
    setInput('')
    setError(null)
    setSending(true)
    try {
      const result = await sendChatMessage(question, history)
      setMessages([...asked, { role: 'assistant', content: result.reply }])
      setUsedRemaining(result.remaining)
    } catch (err) {
      // Gửi không được thì đưa câu hỏi về lại ô nhập để khách gửi lại
      setMessages(history)
      setInput(question)
      setError(getErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void send(input)
  }

  // Bấm link trong câu trả lời: thu khung chat lại nếu nó sẽ che trang vừa mở
  function handleLinkClick(path: string) {
    if (isPhone() || path.startsWith('/booking/')) setOpen(false)
  }

  return (
    <section
      role="dialog"
      aria-label="Trợ lý AI"
      className="fixed inset-x-0 bottom-0 z-40 flex h-[85dvh] flex-col overflow-hidden rounded-t-lg border-t-4 border-sky bg-white shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:h-[36rem] sm:max-h-[calc(100dvh-3rem)] sm:w-[25rem] sm:rounded-lg"
    >
      <div className="bg-navy-pattern flex items-center gap-3 px-4 py-3 text-white">
        <ChatIcon className="size-8 shrink-0 text-sky" />
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-tight font-bold">Trợ lý AI</p>
          <p className="truncate text-sm text-white/70">Phim, suất chiếu và vé</p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            disabled={sending}
            onClick={() => {
              setMessages([])
              setError(null)
            }}
            className="rounded px-2 py-1 text-sm text-white/80 transition hover:bg-paper/10 hover:text-white disabled:opacity-50"
          >
            Trò chuyện mới
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Đóng trợ lý AI"
          className="flex size-9 items-center justify-center rounded text-2xl leading-none text-white/80 transition hover:bg-paper/10 hover:text-white"
        >
          ×
        </button>
      </div>

      {user ? (
        <>
          <div ref={listRef} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">
            <div className="max-w-[90%] rounded-lg bg-gray-100 px-3.5 py-2.5">
              Chào bạn, mình giúp bạn tìm phim, suất chiếu còn ghế, giá vé, combo và cách đặt hoặc hủy vé.
            </div>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => void send(question)}
                    className="rounded-full border border-title px-3 py-1.5 text-left text-title transition hover:bg-sky/10"
                  >
                    {question}
                  </button>
                ))}
              </div>
            )}

            {messages.map(({ role, content }, index) =>
              role === 'user' ? (
                <p key={index} className="ml-auto w-fit max-w-[85%] rounded-lg bg-navy px-3.5 py-2.5 break-words text-white">
                  {content}
                </p>
              ) : (
                <div key={index} className="w-fit max-w-[90%] rounded-lg bg-gray-100 px-3.5 py-2.5 break-words">
                  <ChatText text={content} onLinkClick={handleLinkClick} />
                </div>
              ),
            )}
            {sending && <p className="animate-pulse text-navy/60">Trợ lý đang tìm thông tin...</p>}
            {error && <p className="text-red-600">{error}</p>}
          </div>

          <form onSubmit={handleSubmit} className="border-t border-gray-200 p-3">
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={config.maxLength}
                placeholder="Nhập câu hỏi..."
                aria-label="Câu hỏi cho trợ lý"
                className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-3 py-2 focus:border-title focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || input.trim() === ''}
                className="rounded bg-title px-4 font-semibold text-white transition hover:bg-navy disabled:opacity-50 disabled:hover:bg-title"
              >
                Gửi
              </button>
            </div>
            <p className="mt-2 text-xs text-navy/60">
              Còn {usedRemaining ?? config.remaining}/{config.dailyLimit} câu hỏi hôm nay. AI có thể trả lời sai, vui lòng
              không nhập thông tin cá nhân.
            </p>
          </form>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <p className="text-xl font-bold">Dành riêng cho thành viên</p>
          <p className="mt-3 text-navy/70">
            Đăng nhập để hỏi trợ lý về phim, suất chiếu còn ghế, giá vé và combo hợp với nhóm của bạn.
          </p>
          <Link
            to="/login"
            state={{ from: pathname }}
            className="mt-6 w-full rounded bg-title px-6 py-2.5 font-semibold text-white transition hover:bg-navy"
          >
            Đăng nhập
          </Link>
          <Link
            to="/register"
            className="mt-3 w-full rounded border border-title px-6 py-2.5 font-semibold text-title transition hover:bg-sky/10"
          >
            Đăng ký tài khoản
          </Link>
        </div>
      )}
    </section>
  )
}

export default ChatWidget
