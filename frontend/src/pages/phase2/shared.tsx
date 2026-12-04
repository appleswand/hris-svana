import {Pagination} from '../../components/Pagination'
import { translate } from '../../i18n'
import { useId, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { readPage,readRows, type Scope } from '../../api/phase2'
import { Data, Empty, Failure, Field } from '../../components/ui'
import type { DraftCollections, RequestType } from '../../types/draft'
import { getEmployees } from '../../api/employees'

export const labels: Record<RequestType, string> = {
  cuti: 'Cuti',
  lembur: 'Lembur',
  reimbursement: 'Reimbursement',
  kasbon: 'Kasbon',
  offer: 'Penawaran kerja',
  resign: 'Pengunduran diri',
}
export { ApprovalTimeline, approvers } from '../../components/ApprovalTimeline'

export function Rows<K extends keyof DraftCollections>({
  kind,
  scope = 'admin',
  employee,
  children,
}: {
  kind: K
  scope?: Scope
  employee?: string
  children: (rows: DraftCollections[K][]) => ReactNode
}) {
  const query = useQuery({
    queryKey: ['fase2', kind, scope, employee],
    queryFn: () => readRows(kind, scope, employee),
  })
  return (
    <Data query={{ ...query, data: query.data && { rows: query.data } }}>{({ rows }) => children(rows)}</Data>
  )
}

export function PagedRows<K extends keyof DraftCollections>({kind,children}:{kind:K;children:(rows:DraftCollections[K][])=>ReactNode}){
 const [page,setPage]=useState(1)
 const q=useQuery({queryKey:['fase2',kind,'paged',page],queryFn:()=>readPage(kind,'admin',undefined,page)})
 return <Data query={q}>{({data,meta})=><>{children(data)}<Pagination page={page} size={meta.per_page} total={meta.total} onPage={setPage}/></>}</Data>
}

export function People({
  children,
}: {
  children: (rows: { id: string; full_name: string; manager_id: string | null }[]) => ReactNode
}) {
  const query = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees() })
  return <Data query={query}>{({ data }) => children(data)}</Data>
}

export function Action({
  label,
  perform,
  disabled,
  primary,
}: {
  label: string
  perform: () => Promise<unknown>
  disabled?: boolean
  primary?: boolean
}) {
  const client = useQueryClient()
  const mutation = useMutation({ mutationFn: perform, onSuccess: () => client.invalidateQueries() })
  return (
    <div className="stack">
      <button
        className={primary ? 'primary' : undefined}
        disabled={disabled || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {label}
      </button>
      {mutation.error && <Failure error={mutation.error} retry={() => mutation.mutate()} />}
      {mutation.isSuccess && <small role="status">{translate("Berhasil disimpan.")}</small>}
    </div>
  )
}

export interface Input {
  key: string
  label: string
  type?: string
  choices?: (string | { value: string; label: string })[]
  optional?: boolean
  value?: string | number
  accept?: string
  min?: number
}
export function Form({
  title,
  inputs,
  submit,
  label = 'Simpan',
  after,
  children,
}: {
  title: string
  inputs: Input[]
  submit: (data: FormData) => Promise<unknown>
  label?: string
  after?: () => void
  children?: ReactNode
}) {
  const client = useQueryClient()
  const id = useId()
  const [revision, setRevision] = useState(0)
  const mutation = useMutation({
    mutationFn: submit,
    onSuccess: async () => {
      await client.invalidateQueries()
      setRevision((value) => value + 1)
      after?.()
    },
  })
  return (
    <section className="panel section">
      <h2 id={id}>{title}</h2>
      <form
        key={revision}
        aria-labelledby={id}
        className="form-grid"
        onSubmit={(event) => {
          event.preventDefault()
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget))
        }}
      >
        {inputs.map((field) => (
          <Field key={field.key} label={field.label} field={field.key} error={mutation.error}>
            {field.choices ? (
              <select name={field.key} defaultValue={field.value ?? ''} required={!field.optional}>
                <option value="">{translate("Pilih")}</option>
                {field.choices.map((entry) => {
                  const value = typeof entry === 'string' ? entry : entry.value
                  return (
                    <option key={value} value={value}>
                      {typeof entry === 'string' ? entry : entry.label}
                    </option>
                  )
                })}
              </select>
            ) : field.type === 'textarea' ? (
              <textarea name={field.key} defaultValue={field.value} required={!field.optional} />
            ) : (
              <input
                name={field.key}
                type={field.type ?? 'text'}
                defaultValue={field.value}
                required={!field.optional}
                accept={field.accept}
                min={field.min ?? (field.type === 'number' ? 0 : undefined)}
              />
            )}
          </Field>
        ))}
        {children}
        {mutation.error && <Failure error={mutation.error} />}
        <div className="actions">
          <button className="primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Memproses…' : label}
          </button>
        </div>
        {mutation.isSuccess && <p role="status">{translate("Berhasil disimpan.")}</p>}
      </form>
    </section>
  )
}
export const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim()
export function Missing({ text }: { text: string }) {
  return <Empty title={text} description={translate("Data akan muncul setelah tersedia.")} />
}
