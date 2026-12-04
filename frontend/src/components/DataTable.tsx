import { translate } from '../i18n'
import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Download } from 'lucide-react'
import { Empty, Field, exportCsv } from './ui'

interface Column<T> {
  title: string
  value: (row: T) => string | number
  render?: (row: T) => ReactNode
  numeric?: boolean
  csv?: boolean
}

export function DataTable<T extends { id: string }>({ columns, rows, empty, action, name, serverPage = false }: {
  columns: Column<T>[]; rows: T[]; empty?: string; action?: ReactNode; name: string; serverPage?: boolean;
}) {
  const [sort, setSort] = useState<{ title: string; order: 1 | -1 }>()
  const [filter, setFilter] = useState('')
  const [hidden, setHidden] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [scroll,setScroll]=useState(0)
  const size = serverPage ? Math.max(1,rows.length) : 10
  const visible = columns.filter((column) => !hidden.includes(column.title))
  const searched = rows.filter((row) => visible.some((column) => String(column.value(row)).toLocaleLowerCase('id').includes(filter.toLocaleLowerCase('id'))))
  const sorted = columns.find((column) => column.title === sort?.title)
  if (sorted && sort) searched.sort((left, right) => {
    const a = sorted.value(left)
    const b = sorted.value(right)
    return sort.order * (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'id', { numeric: true }))
  })
  const pages = Math.max(1, Math.ceil(searched.length / size))
  const current = Math.min(page, pages)
  const displayed = searched.slice((current - 1) * size, current * size)
  const start=serverPage ? Math.min(Math.max(0, Math.floor(scroll/56)-2),Math.max(0,displayed.length-10)) : 0
  const windowRows=serverPage ? displayed.slice(start,start+12) : displayed
  const spacer=(count:number)=>count>0&&<tr aria-hidden="true"><td colSpan={visible.length} style={{height:count*56,padding:0,border:0}}/></tr>
  return <>
    <div className="filters">
      <Field label={translate("Filter tabel")}><input value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1) }} /></Field>
      <details className="popup"><summary className="button">{translate("Pilih kolom")}</summary><div className="popover panel section">
        {columns.map(({ title }) => <label className="check" key={title}><input type="checkbox" checked={!hidden.includes(title)} disabled={!hidden.includes(title) && visible.length === 1}
          onChange={() => setHidden(hidden.includes(title) ? hidden.filter((item) => item !== title) : [...hidden, title])} />{translate(title)}</label>)}
      </div></details>
      <button disabled={!displayed.length} onClick={() => {
        const csvColumns = visible.filter((column) => column.csv !== false)
        exportCsv(csvColumns.map((column) => column.title), displayed.map((row) => csvColumns.map((column) => String(column.value(row)))), name)
      }}><Download size={16} /> {translate("Ekspor CSV")}</button>
    </div>
    {!displayed.length ? <Empty title={empty} action={action} /> : <div className="table-wrap" style={serverPage?{maxHeight:448,overflow:"auto"}:undefined} onScroll={serverPage?e=>setScroll(e.currentTarget.scrollTop):undefined} tabIndex={0} role="region" aria-label={translate("Tabel data")}>
      <table><thead><tr>{visible.map(({ title, numeric }) => <th key={title} scope="col" className={numeric ? 'numeric' : undefined}
        aria-sort={sort?.title === title ? sort.order === 1 ? 'ascending' : 'descending' : undefined}>
        <button className="table-sort" onClick={() => setSort({ title, order: sort?.title === title && sort.order === 1 ? -1 : 1 })}>
          {translate(title)}{sort?.title === title && (sort.order === 1 ? <ChevronUp size={15} /> : <ChevronDown size={15} />)}
        </button>
      </th>)}</tr></thead><tbody>{spacer(start)}{windowRows.map((row) => <tr key={row.id} style={serverPage?{height:56}:undefined}>{visible.map((column) => <td key={column.title} className={column.numeric ? 'numeric' : undefined}>
        {column.render ? column.render(row) : column.value(row)}
      </td>)}</tr>)}{spacer(displayed.length-start-windowRows.length)}</tbody></table>
    </div>}
    {pages > 1 && <div className="pagination"><button disabled={current <= 1} onClick={() => setPage(current - 1)}>{translate("Sebelumnya")}</button><span>{translate("Halaman")} {current} {translate("dari")} {pages}</span><button disabled={current >= pages} onClick={() => setPage(current + 1)}>{translate("Selanjutnya")}</button></div>}
  </>
}
