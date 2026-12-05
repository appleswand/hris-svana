import { translate } from '../../i18n'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Markdown from 'react-markdown'
import { getMessages, sendMessage, approveAssistantAction } from '../../api/assistant'
import { Data, Field, Failure } from '../../components/ui'
import { useSession } from '../../components/session'
import { Action } from '../phase2/shared'
import type { AssistantMessage } from '../../types/draft/phase3'

export function safeSource(link: string) {
  try {
    const url = new URL(link, window.location.origin)
    return (url.origin === window.location.origin && ['http:', 'https:'].includes(url.protocol)) ||
      url.protocol === 'https:'
      ? url.href
      : undefined
  } catch {
    return undefined
  }
}
function Reply({ msg }: { msg: AssistantMessage }) {
  const [review, setReview] = useState('')
  const [completed, setCompleted] = useState<string[]>([])
  return (
    <article className="panel section">
      <strong>{msg.role === 'assistant' ? 'Vana' : 'Anda'}</strong>
      <div className="markdown">
        <Markdown
          skipHtml
          components={{
            img: () => null,
            a: ({ href, children }) => <a href={safeSource(href ?? '')}>{children}</a>,
          }}
        >
          {msg.content}
        </Markdown>
      </div>
      {msg.sources.length > 0 && (
        <div className="stack">
          <h3>{translate("Sumber")}</h3>
          {msg.sources.map((s) => (
            <a key={s.link + s.label} className="arrow-link" href={safeSource(s.link)}>
              {s.label}
            </a>
          ))}
        </div>
      )}
      {msg.proposed_actions.map((a) => (
        <div className="section panel" key={a.id}>
          <h3>{a.label}</h3>
          <p>{a.summary}</p>
          {completed.includes(a.id) ? (
            <p role="status">{translate("Usulan disetujui.")}</p>
          ) : review === a.id ? (
            <div className="actions">
              <Action
                label={translate("Setujui aksi ini")}
                perform={async () => {
                  await approveAssistantAction(a.id)
                  setCompleted([...completed, a.id])
                }}
              />
              <button onClick={() => setReview('')}>{translate("Batal")}</button>
            </div>
          ) : (
            <button onClick={() => setReview(a.id)}>{translate("Tinjau &amp; setujui")}</button>
          )}
        </div>
      ))}
    </article>
  )
}
const prompts = [
  'Sisa cuti saya berapa?',
  'Kenapa potongan saya naik bulan ini?',
  'Siapa yang kontraknya habis bulan depan?',
]
export function Vana() {
  const me = useSession()
  const key = ['vana', me.user_id]
  const client = useQueryClient()
  const query = useQuery({ queryKey: key, queryFn: getMessages })
  const [input, setInput] = useState('')
  const [question, setQuestion] = useState('')
  const [reply, setReply] = useState<AssistantMessage>()
  const [error, setError] = useState<Error>()
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  async function send(text: string) {
    if (!text.trim() || abort.current) return
    const control = new AbortController()
    abort.current = control
    setQuestion(text)
    setInput('')
    setError(undefined)
    setReply(undefined)
    try {
      const result = await sendMessage(text, setReply, control.signal)
      client.setQueryData<AssistantMessage[]>(key, (old) => [
        ...(old ?? []),
        {
          id: crypto.randomUUID(),
          role: 'user',
          content: text,
          sources: [],
          proposed_actions: [],
          created_at: new Date().toISOString(),
        },
        result,
      ])
    } catch (e) {
      if (!control.signal.aborted) {
        setError(e instanceof Error ? e : new Error('Pengiriman gagal.'))
        setInput(text)
      }
    } finally {
      if (!control.signal.aborted) {
        setQuestion('')
        setReply(undefined)
      }
      abort.current = null
    }
  }
  return (
    <section className="section">
      <header className="person">
        <img className="avatar" src="/vana.png" alt="Vana" />
        <div>
          <h1>{translate("Tanya Vana")}</h1>
          <small>{translate("Vana menjawab dari data HR dan Peraturan Perusahaan. Jawaban yang dibuat AI selalu diberi tanda. Periksa sumbernya.")}</small>
        </div>
      </header>
      <Data query={{ ...query, data: query.data && { rows: query.data } }}>
        {({ rows }) => (
          <>
            {!rows.length && !question && (
              <div className="stack">
                <h2>{translate("Apa yang ingin Anda ketahui?")}</h2>
                {prompts.map((p) => (
                  <button key={p} onClick={() => void send(p)}>
                    {p}
                  </button>
                ))}
              </div>
            )}
            {rows.map((m) => (
              <Reply key={m.id} msg={m} />
            ))}
            {question && (
              <>
                <p>{question}</p>
                {reply ? <Reply msg={reply} /> : <p role="status">{translate("Vana sedang menyiapkan jawaban…")}</p>}
              </>
            )}
            {error && <Failure error={error} retry={() => void send(input)} />}
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                void send(input)
              }}
            >
              <Field label={translate("Pertanyaan Anda")}>
                <textarea value={input} onChange={(e) => setInput(e.target.value)} required />
              </Field>
              <button className="primary" disabled={!!question || !input.trim()}> {translate("Kirim pertanyaan")} </button>
            </form>
          </>
        )}
      </Data>
    </section>
  )
}
export function VanaPanel() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    else if (!open && dialog.current?.open) dialog.current.close()
  }, [open])
  return (
    <>
      <button aria-label={translate("Buka Tanya Vana")} title={translate("Tanya Vana (Ctrl/Cmd + K)")} onClick={() => setOpen(true)}> {translate("Vana")} </button>
      <dialog
        ref={dialog}
        className="vana-panel"
        aria-label={translate("Tanya Vana")}
        onCancel={() => setOpen(false)}
        onClose={() => setOpen(false)}
      >
        {open && (
          <>
            <button onClick={() => setOpen(false)}>{translate("Tutup panel")}</button>
            <Vana />
          </>
        )}
      </dialog>
    </>
  )
}
