import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AlertCircle, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { date, rupiah } from '../format'

export function Heading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</header>
}

export function Empty({ title = 'Belum ada data', description = 'Data yang tersedia akan muncul di sini.', action }: {
  title?: string; description?: string; action?: ReactNode;
}) {
  return <div className="empty"><img src="/vana.png" width="72" height="72" alt="" /><h2>{title}</h2><p>{description}</p>{action}</div>
}
export function Failure({ error, retry }: { error: Error; retry?: () => void }) {
  return <div className="failure" role="alert"><AlertCircle size={20} /><div><strong>Terjadi kendala</strong><p>{error.message}</p></div>{retry && <button onClick={retry}>Coba lagi</button>}</div>
}
export function Loading() {
  return <div className="skeleton" role="status" aria-label="Memuat data"><i /><i /><i /></div>
}

export function Data<T>({ query, children, empty, action }: {
  query: { isPending: boolean; error: Error | null; data: T | undefined; refetch: () => unknown };
  children: (data: T) => ReactNode; empty?: string; action?: ReactNode;
}) {
  if (query.isPending) return <Loading />
  if (query.error) return <Failure error={query.error} retry={() => void query.refetch()} />
  if (!query.data || (Array.isArray(query.data) && !query.data.length)) return <Empty title={empty} action={action} />
  return children(query.data)
}

export function Badge({ value }: { value: string }) {
  const tone = ['aktif', 'hadir', 'disetujui', 'dibayar', 'lulus', 'dikunci'].includes(value) ? 'green'
    : ['ditolak', 'alpa', 'phk', 'kritis', 'gagal'].includes(value) ? 'red'
      : ['terlambat', 'menunggu', 'diajukan', 'peringatan', 'cuti'].includes(value) ? 'amber' : 'blue'
  return <span className={`badge ${tone}`}>{value.replaceAll('_', ' ')}</span>
}

export function Table({ headings, rows, numeric = [], empty, action }: {
  headings: string[]; rows: { id: string; cells: ReactNode[] }[]; numeric?: number[]; empty?: string; action?: ReactNode;
}) {
  if (!rows.length) return <Empty title={empty} action={action} />
  return <div className="table-wrap" tabIndex={0} role="region" aria-label={headings.join(', ')}><table>
    <thead><tr>{headings.map((heading, i) => <th key={heading} scope="col" className={numeric.includes(i) ? 'numeric' : undefined}>{heading}</th>)}</tr></thead>
    <tbody>{rows.map(({ id, cells }) => <tr key={id}>{cells.map((cell, i) => <td key={headings[i]} className={numeric.includes(i) ? 'numeric' : undefined}>{cell}</td>)}</tr>)}</tbody>
  </table></div>
}

export function Field({ label, children, field, error }: { label: string; children: ReactNode; field?: string; error?: Error | null }) {
  const id = useId()
  const message = field && error instanceof ApiError ? error.details.fields?.[field] : undefined
  return <label className="field">{label}{children}{message && <small id={id} className="field-error" role="alert">{Array.isArray(message) ? message.join(' ') : message}</small>}</label>
}
export function ArrowLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="arrow-link" to={to}>{children}<ChevronRight size={17} aria-hidden /></Link>
}
export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export function MoneyText({ value }: { value: number }) { return <span className="numeric">{rupiah(value)}</span> }
export function DateText({ value }: { value?: string | null }) { return <time dateTime={value ?? undefined}>{date(value)}</time> }
export function MaskedText({ value }: { value?: string | null }) { return <span>{value?.includes('*') ? value : value ? '********' : '—'}</span> }
export function FilterBar({ children }: { children: ReactNode }) { return <div className="filters">{children}</div> }
export function StatCard({ label, value, icon, tone, caption }: { label: string; value: number; icon: ReactNode; tone: string; caption: string }) {
  return <article className="panel stat"><div className={`icon-tile ${tone}`}>{icon}</div><p>{label}</p><strong>{value}</strong><small>{caption}</small></article>
}
export { Heading as PageHeader, Badge as StatusBadge, Empty as EmptyState }

export function ConfirmDialog({ open, title, description, onCancel, onConfirm, busy }: {
  open: boolean; title: string; description?: string; onCancel: () => void; onConfirm: () => void; busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const element = dialog.current
    if (open && !element?.open) element?.showModal()
    if (!open && element?.open) element.close()
  }, [open])
  return <dialog ref={dialog} aria-labelledby={id} onCancel={onCancel}><h2 id={id}>{title}</h2><p>{description}</p>
    <div className="actions"><button autoFocus onClick={onCancel}>Batal</button><button className="primary" disabled={busy} onClick={onConfirm}>Konfirmasi</button></div>
  </dialog>
}

export function exportCsv(headings: string[], rows: string[][], name: string) {
  const escape = (value: string) => {
    const safe = /^[=+@\-\t\r\n]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const csv = [headings, ...rows].map((row) => row.map(escape).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
