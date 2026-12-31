import type { ReactNode } from 'react'
import { Link } from 'react-router'

interface ChatTextProps {
  text: string
  onLinkClick: (path: string) => void
}

// Câu trả lời của trợ lý: hiểu **chữ đậm**, danh sách "- ..." và link trong web [chữ](/duong-dan).
// Mọi thứ khác hiện nguyên dạng chữ, không chèn HTML nên nội dung lạ không chạy được mã
function ChatText({ text, onLinkClick }: ChatTextProps) {
  function renderInline(line: string): ReactNode[] {
    return line.split(/(\*\*.+?\*\*|\[[^\]]+\]\(\/(?!\/)[^)\s]*\))/).map((part, index) => {
      const link = /^\[(.+)\]\((.+)\)$/.exec(part)
      if (link) {
        return (
          <Link key={index} to={link[2]} onClick={() => onLinkClick(link[2])} className="font-semibold text-title underline hover:text-navy">
            {link[1]}
          </Link>
        )
      }
      if (part.startsWith('**')) return <strong key={index}>{renderInline(part.slice(2, -2))}</strong>
      return part
    })
  }

  return (
    <div className="space-y-2">
      {text
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line, index) => {
          const item = /^\s*[-*•]\s+(.+)$/.exec(line)
          if (!item) return <p key={index}>{renderInline(line)}</p>
          return (
            <p key={index} className="flex gap-2">
              <span aria-hidden="true">•</span>
              <span className="min-w-0">{renderInline(item[1])}</span>
            </p>
          )
        })}
    </div>
  )
}

export default ChatText
