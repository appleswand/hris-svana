import { translate } from '../i18n'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { date, rupiah } from '../format'

export function Heading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <header className="page-heading"><div><h1>{translate(title)}</h1>{description && <p>{typeof description==="string"?translate(description):description}</p>}</div>{action}</header>
}

export function Empty({ title = 'Belum ada data', description = 'Data yang tersedia akan muncul di sini.', action }: {
  title?: string; description?: string; action?: ReactNode;
}) {
  return <div className="empty"><img src="/vana.png" width="72" height="72" alt="" /><h2>{translate(title)}</h2><p>{typeof description==="string"?translate(description):description}</p>{action}</div>
}
export function Failure({ error, retry }: { error: Error; retry?: () => void }) {
  return <div className="failure" role="alert"><AlertCircle size={20} /><div><strong>{translate("Terjadi kendala")}</strong><p>{error.message}</p></div>{retry && <button onClick={retry}>{translate("Coba lagi")}</button>}</div>
}
export function Loading() {
  return <div className="skeleton" role="status" aria-label={translate("Memuat data")}><i /><i /><i /></div>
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
  const [scroll,setScroll]=useState(0)
  const virtual=rows.length>20
  const start=virtual?Math.min(Math.max(0,Math.floor(scroll/56)-2),Math.max(0,rows.length-10)):0
  const displayed=virtual?rows.slice(start,start+12):rows
  const spacer=(n:number)=>n>0&&<tr aria-hidden="true"><td colSpan={headings.length} style={{height:n*56,padding:0,border:0}}/></tr>
  if (!rows.length) return <Empty title={empty} action={action} />
  return <div className="table-wrap" style={virtual?{maxHeight:448,overflow:"auto"}:undefined} onScroll={virtual?e=>setScroll(e.currentTarget.scrollTop):undefined} tabIndex={0} role="region" aria-label={headings.join(', ')}><table>
    <thead><tr>{headings.map((heading, i) => <th key={heading} scope="col" className={numeric.includes(i) ? 'numeric' : undefined}>{heading}</th>)}</tr></thead>
    <tbody>{spacer(start)}{displayed.map(({ id, cells }) => <tr key={id} style={virtual?{height:56}:undefined}>{cells.map((cell, i) => <td key={headings[i]} className={numeric.includes(i) ? 'numeric' : undefined}>{cell}</td>)}</tr>)}{spacer(rows.length-start-displayed.length)}</tbody>
  </table></div>
}

export function Field({ label, children, field, error }: { label: string; children: ReactNode; field?: string; error?: Error | null }) {
  const id = useId()
  const message = field && error instanceof ApiError ? error.details.fields?.[field] : undefined
  return <label className="field">{translate(label)}{children}{message && <small id={id} className="field-error" role="alert">{Array.isArray(message) ? message.join(' ') : message}</small>}</label>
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
  return <article className="panel stat"><div className={`icon-tile ${tone}`}>{icon}</div><p>{translate(label)}</p><strong>{value}</strong><small>{translate(caption)}</small></article>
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
  return <dialog ref={dialog} aria-labelledby={id} onCancel={onCancel}><h2 id={id}>{translate(title)}</h2><p>{typeof description==="string"?translate(description):description}</p>
    <div className="actions"><button autoFocus onClick={onCancel}>{translate("Batal")}</button><button className="primary" disabled={busy} onClick={onConfirm}>{translate("Konfirmasi")}</button></div>
  </dialog>
}

export { exportCsv } from '../format-csv'
