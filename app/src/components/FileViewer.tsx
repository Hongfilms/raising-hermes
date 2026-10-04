import { useCallback, useEffect, useState } from 'react'
import { bridge, lessonDocUrl, lessonImageUrl, type FileEntry } from '../agent/bridge'
import { Markdown } from './Markdown'

const size = (n: number) => (n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`)

interface ViewerProps {
  files: FileEntry[]
  load: (name: string) => Promise<string>
  imageUrl?: (name: string) => string
  onReveal?: () => void
  /** 📄 완성본 문서 주소 · 기본 앱으로 열기 · (없을 때) 만들기 */
  docUrl?: (name: string) => string
  onOpenDoc?: (name: string) => void
  onFinish?: () => Promise<void>
}

/** 결과물 파일을 눌러 화면에서 바로 읽는다. 그림은 미리보기로 바로 보여준다. */
export function FileViewer({ files, load, imageUrl, onReveal, docUrl, onOpenDoc, onFinish }: ViewerProps) {
  const finalHtml = files.find((f) => f.final === 'html')
  const finalPdf = files.find((f) => f.final === 'pdf')
  const canFinish = !finalHtml && !!onFinish && files.some((f) => f.text && /\.(md|markdown|json|csv)$/i.test(f.name) && !f.name.includes('/'))
  const [making, setMaking] = useState(false)
  const [open, setOpen] = useState<string>()
  const [content, setContent] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const images = imageUrl ? files.filter((f) => f.image) : []
  const docs = files.filter((f) => !f.final && !(imageUrl && f.image && !f.name.endsWith('.svg')))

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

  // 처음엔 가장 먼저 보이는 글 문서를 자동으로 연다 (완성본이 있으면 그것이 대표라 따로 열지 않는다)
  useEffect(() => {
    if (open || finalHtml) return
    const first = files.find((f) => f.text && f.name.endsWith('.md')) ?? files.find((f) => f.text && !f.name.endsWith('.svg'))
    if (first) void show(first.name)
  }, [files, open, show])

  return (
    <div className="file-viewer">
      {finalHtml && docUrl && (
        <div className="final-doc">
          <div className="final-head">
            <b>📄 완성본</b>
            <span>{finalHtml.name.replace(/^완성본 - /, '').replace(/\.html$/, '')}</span>
            <a className="btn small primary" href={docUrl(finalHtml.name)} target="_blank" rel="noopener noreferrer">
              크게 보기
            </a>
            {finalPdf &&
              (onOpenDoc ? (
                <button className="btn small" onClick={() => onOpenDoc(finalPdf.name)}>
                  PDF 열기
                </button>
              ) : (
                <a className="btn small" href={docUrl(finalPdf.name)} target="_blank" rel="noopener noreferrer">
                  PDF 열기
                </a>
              ))}
          </div>
          {/* 스크립트는 틀에서도, 응답 머리말(CSP)에서도 막혀 있다. 문서 속 링크는 새 창으로 연다 */}
          <iframe className="final-frame" title="완성본 미리보기" src={docUrl(finalHtml.name)} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
        </div>
      )}
      {canFinish && (
        <div className="final-make">
          <span>이 결과물은 아직 글 조각이에요.</span>
          <button
            className="btn small primary"
            disabled={making}
            onClick={() => {
              setMaking(true)
              void onFinish?.().finally(() => setMaking(false))
            }}
          >
            {making ? '만드는 중…' : '📄 완성본으로 만들기'}
          </button>
          <small>이미 만든 결과물을 문서(HTML·PDF)로 만들 뿐이라 한도를 쓰지 않아요.</small>
        </div>
      )}
      {finalHtml && <h4 className="work-files">작업 파일</h4>}
      {!!images.length && imageUrl && (
        <div className="image-grid">
          {images.map((f) => (
            <a key={f.name} href={imageUrl(f.name)} target="_blank" rel="noopener noreferrer" className="image-card" title="눌러서 크게 보기">
              <img src={imageUrl(f.name)} alt={f.name} loading="lazy" />
              <small>🎨 {f.name}</small>
            </a>
          ))}
        </div>
      )}
      <div className="file-chips">
        {docs.map((f) => (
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
  const imageUrl = useCallback((name: string) => lessonImageUrl(profile, lessonId, name), [profile, lessonId])
  const reveal = useCallback(() => {
    bridge.revealLesson(profile, lessonId).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [profile, lessonId])
  const docUrl = useCallback((name: string) => lessonDocUrl(profile, lessonId, name), [profile, lessonId])
  const openDoc = useCallback(
    (name: string) => {
      bridge.openLessonDoc(profile, lessonId, name).catch((e) => setError(e instanceof Error ? e.message : String(e)))
    },
    [profile, lessonId],
  )
  const finish = useCallback(
    () =>
      bridge
        .finishLesson(profile, lessonId)
        .then((r) => setFiles(r.files))
        .catch((e) => setError(e instanceof Error ? e.message : String(e))),
    [profile, lessonId],
  )

  if (error) return <p className="error">{error}</p>
  if (!files) return <p className="empty">결과물을 찾는 중…</p>
  if (!files.length) return <p className="empty">결과물 파일이 없어요.</p>
  return <FileViewer files={files} load={load} imageUrl={imageUrl} onReveal={reveal} docUrl={docUrl} onOpenDoc={openDoc} onFinish={finish} />
}
