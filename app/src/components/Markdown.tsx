import type { ReactNode } from 'react'

/**
 * 결과물 마크다운을 읽기 좋게 보여주는 가벼운 렌더러.
 * HTML을 그대로 끼워 넣지 않고 React 요소로만 만든다 (결과물 속 스크립트가 실행되지 않게).
 */
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)<>]+)/g
const LIST_ITEM = /^\s*([-*]|\d+\.)\s+/

function inline(text: string): ReactNode[] {
  return text
    .split(INLINE)
    .filter(Boolean)
    .map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
      if (link) {
        return (
          <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">
            {link[1]}
          </a>
        )
      }
      if (/^https?:\/\//.test(part)) {
        return (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer">
            {part}
          </a>
        )
      }
      return <span key={i}>{part}</span>
    })
}

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.startsWith('```')) {
      const code: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++])
      i++
      blocks.push(<pre key={blocks.length}>{code.join('\n')}</pre>)
      continue
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      const Tag = `h${Math.min(6, heading[1].length + 2)}` as 'h3' | 'h4' | 'h5' | 'h6'
      blocks.push(<Tag key={blocks.length}>{inline(heading[2])}</Tag>)
      i++
      continue
    }
    if (LIST_ITEM.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items: string[] = []
      while (i < lines.length && LIST_ITEM.test(lines[i])) items.push(lines[i++].replace(LIST_ITEM, ''))
      const List = ordered ? 'ol' : 'ul'
      blocks.push(
        <List key={blocks.length}>
          {items.map((t, j) => (
            <li key={j}>{inline(t)}</li>
          ))}
        </List>,
      )
      continue
    }
    if (!line.trim()) {
      i++
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```)/.test(lines[i]) && !LIST_ITEM.test(lines[i])) para.push(lines[i++])
    blocks.push(
      <p key={blocks.length}>
        {para.map((t, j) => (
          <span key={j}>
            {j > 0 && <br />}
            {inline(t)}
          </span>
        ))}
      </p>,
    )
  }
  return <div className="md">{blocks}</div>
}
