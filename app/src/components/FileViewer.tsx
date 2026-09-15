import { useCallback, useEffect, useState } from 'react'
import { bridge, type FileEntry } from '../agent/bridge'
import { Markdown } from './Markdown'

const size = (n: number) => (n < 1024 ? `${n}B` : `${(n / 1024).toFixed(1)}KB`)

interface ViewerProps {
  files: FileEntry[]
  load: (name: string) => Promise<string>
  onReveal?: () => void
}

/** 결과물 파일을 눌러 화면에서 바로 읽는다 (마크다운은 정리된 모양으로) */
export function FileViewer({ files, load, onReveal }: ViewerProps) {
  const [open, setOpen] = useState<string>()
  const [content, setContent] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const show = useCallback(
    async (name: string) => {
      setOpen(name)
      setLoading(true)
      setError('')
      try {
        setContent(await load(name))
      } catch (e) {
        setContent(undefined)
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setLoading(false)
      }
    },
    [load],
  )

  // 처음엔 가장 먼저 보이는 문서를 자동으로 연다
  useEffect(() => {
    if (open) return
    const first = files.find((f) => f.text && f.name.endsWith('.md')) ?? files.find((f) => f.text)
    if (first) void show(first.name)
  }, [files, open, show])

  return (
    <div className="file-viewer">
      <div className="file-chips">
        {files.map((f) => (
          <button key={f.name} className={`file-chip ${open === f.name ? 'on' : ''}`} disabled={!f.text} title={f.text ? '눌러서 보기' : '텍스트가 아니라 폴더에서 열어 주세요'} onClick={() => void show(f.name)}>
            📄 {f.name} <small>{size(f.size)}</small>
          </button>
        ))}
        {onReveal && (
          <button className="btn small ghost" onClick={onReveal}>
            📂 Finder에서 폴더 열기
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
      {loading ? (
        <p className="empty">여는 중…</p>
      ) : (
        open &&
        content !== undefined && <div className="file-body">{open.endsWith('.md') ? <Markdown text={content} /> : <pre className="file-raw">{content}</pre>}</div>
      )}
    </div>
  )
}

/** 주민의 수업 결과물 보기 */
export function LessonFiles({ profile, lessonId }: { profile: string; lessonId: string }) {
  const [files, setFiles] = useState<FileEntry[]>()
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    bridge
      .lessonFiles(profile, lessonId)
      .then((r) => alive && setFiles(r.files))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [profile, lessonId])

  const load = useCallback((name: string) => bridge.lessonFile(profile, lessonId, name).then((r) => r.text), [profile, lessonId])
  const reveal = useCallback(() => {
    bridge.revealLesson(profile, lessonId).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [profile, lessonId])

  if (error) return <p className="error">{error}</p>
  if (!files) return <p className="empty">결과물을 찾는 중…</p>
  if (!files.length) return <p className="empty">결과물 파일이 없어요.</p>
  return <FileViewer files={files} load={load} onReveal={reveal} />
}
