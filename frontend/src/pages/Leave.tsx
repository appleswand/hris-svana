import {ResultPages} from '../components/Pagination'
import {useScopedPage} from '../components/use-scoped-page'
import { translate } from '../i18n'
import { ApprovalTimeline } from '../components/ApprovalTimeline'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, format, parseISO } from 'date-fns'
import { id as indonesian } from 'date-fns/locale'
import { Plus } from 'lucide-react'
import { getEmployees } from '../api/employees'
import { createLeave, decideLeave, getBalances, getLeaves, getLeaveTypes, type LeaveInput } from '../api/leave'
import { useSession } from '../components/session'
import { Data, Empty, Failure, Field, Heading, Table } from '../components/ui'
import { date, localToday } from '../format'

export function Leave({ employeeView = false }: { employeeView?: boolean }) {
  const me = useSession()
  const client = useQueryClient()
  const [view, setView] = useState<'inbox' | 'calendar' | 'balances'>('inbox')
  const [weekStart, setWeekStart] = useState(localToday)
  const [person, setPerson] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [decision, setDecision] = useState<{ ids: string[]; action: 'approve' | 'reject' | 'cancel' }>()
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState(false)
  const [type, setType] = useState('')
  const [start, setStart] = useState('')
  const employee_id = employeeView ? me.employee_id ?? '' : undefined
  const types = useQuery({ queryKey: ['leave-types'], queryFn: getLeaveTypes })
  const balances = useQuery({ queryKey: ['balances', employee_id], queryFn: () => getBalances(employee_id ?? ''), enabled: !!employee_id })
  const teamBalances = useQuery({ queryKey: ['balances', person], queryFn: () => getBalances(person), enabled: view === 'balances' && !!person })
  const teamCalendar = useQuery({ queryKey: ['leaves', 'calendar'], queryFn: () => getLeaves({ status: 'disetujui' }), enabled: view === 'calendar' })
  const [listPage,setListPage]=useScopedPage(employee_id,status)
  const requests = useQuery({ queryKey: ['leaves', employee_id, status,listPage], queryFn: () => getLeaves({ employee_id, status,page:listPage,per_page:50 }), enabled: !employeeView || !!employee_id })
  const people = useQuery({ queryKey: ['employees'], queryFn: () => getEmployees(), enabled: !employeeView })
  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: ['leaves'] }), client.invalidateQueries({ queryKey: ['balances'] }),
    client.invalidateQueries({ queryKey: ['dashboard'] }),
  ])
  const create = useMutation({
    mutationFn: ({ input, file }: { input: LeaveInput; file?: File }) => createLeave(input, employee_id ?? '', file),
    onSuccess: async () => { setEditing(false); setStart(''); setType(''); await refresh() },
  })
  const decide = useMutation({
    mutationFn: async ({ ids, action, note }: { ids: string[]; action: 'approve' | 'reject' | 'cancel'; note?: string }) => {
      const results = await Promise.allSettled(ids.map((id) => decideLeave(id, action, me.user_id, note)))
      const failed = ids.filter((_, index) => results[index].status === 'rejected')
      if (failed.length) {
        setDecision({ ids: failed, action })
        setSelected(failed)
        throw new Error(`${failed.length} pengajuan gagal diproses. Anda dapat mencoba kembali.`)
      }
    },
    onSuccess: () => { setDecision(undefined); setSelected([]) },
    onSettled: refresh,
  })
  const canDecide = !employeeView && (me.role === 'admin_hr' || me.role === 'manajer')
  function select(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input = Object.fromEntries(['leave_type_id', 'start_date', 'end_date', 'reason'].map((key) => [key, String(form.get(key) ?? '')])) as LeaveInput
    const attachment = form.get('attachment')
    create.mutate({ input, file: attachment instanceof File && attachment.size > 0 ? attachment : undefined })
  }
  const add = employee_id && <button className="primary" onClick={() => setEditing(!editing)}><Plus size={17} /> {translate("Ajukan cuti")}</button>
  return <>
    <Heading title={employeeView ? 'Cuti Anda' : 'Pengajuan cuti'} description={employeeView ? 'Lihat saldo dan kelola pengajuan Anda.' : 'Tinjau permohonan cuti karyawan.'} action={add} />
    {employee_id && <section className="panel section"><h2>{translate("Saldo cuti")}</h2><Data query={balances}>{({ data }) => data.length
      ? <dl className="summary">{data.map((item) => <div key={item.leave_type_id}><dt>{types.data?.data.find((entry) => entry.id === item.leave_type_id)?.name ?? 'Cuti'} · {item.year}</dt><dd>{item.remaining} {translate("hari")}</dd></div>)}</dl>
      : <Empty title={translate("Belum ada saldo cuti")} />}</Data></section>}
    {editing && employee_id && <section className="panel section"><h2>{translate("Pengajuan baru")}</h2><Data query={types}>{({ data }) => <form className="form-grid" onSubmit={submit}>
      <Field label={translate("Jenis cuti")} field="leave_type_id" error={create.error}><select name="leave_type_id" value={type} onChange={(e) => setType(e.target.value)} required><option value="">{translate("Pilih jenis cuti")}</option>{data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label={translate("Tanggal mulai")} field="start_date" error={create.error}><input name="start_date" type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></Field>
      <Field label={translate("Tanggal selesai")} field="end_date" error={create.error}><input name="end_date" type="date" min={start || undefined} required /></Field>
      <Field label={translate("Lampiran")} field="attachment" error={create.error}><input name="attachment" type="file" accept="image/*,application/pdf" required={data.find((item) => item.id === type)?.requires_attachment} /></Field>
      <Field label={translate("Alasan")} field="reason" error={create.error}><textarea name="reason" required /></Field>
      {create.error && <Failure error={create.error} />}
      <div className="actions"><button className="primary" disabled={create.isPending}>{translate("Kirim pengajuan")}</button><button type="button" onClick={() => setEditing(false)}>{translate("Batal")}</button></div>
    </form>}</Data></section>}
    {!employeeView && <nav className="actions" aria-label={translate("Bagian cuti")}>
      <button aria-pressed={view === 'inbox'} onClick={() => setView('inbox')}>{translate("Kotak masuk")}</button>
      <button aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>{translate("Kalender tim")}</button>
      <button aria-pressed={view === 'balances'} onClick={() => setView('balances')}>{translate("Saldo karyawan")}</button>
    </nav>}
    {view === 'calendar' && <section className="panel section"><h2>{translate("Kalender tim")}</h2>
      <Field label={translate("Tanggal awal")}><input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} required /></Field>
      {weekStart ? <Data query={teamCalendar}>{({ data }) => <div className="calendar">{Array.from({ length: 7 }, (_, offset) => addDays(parseISO(weekStart), offset)).map((day) => {
        const key = format(day, 'yyyy-MM-dd')
        const items = data.filter((item) => item.start_date <= key && item.end_date >= key)
        return <div className="stack" key={key}><strong>{format(day, 'EEE, d MMM', { locale: indonesian })}</strong>{items.length ? items.map((item) =>
          <p key={item.id}>{people.data?.data.find((entry) => entry.id === item.employee_id)?.full_name ?? 'Karyawan'}</p>) : <small>{translate("Tidak ada cuti")}</small>}</div>
      })}</div>}</Data> : <Empty title={translate("Pilih tanggal awal")} />}
    </section>}
    {view === 'balances' && <section className="panel section"><h2>{translate("Saldo karyawan")}</h2>
      <Data query={people}>{({ data }) => <Field label={translate("Karyawan")}><select value={person} onChange={(e) => setPerson(e.target.value)}><option value="">{translate("Pilih karyawan")}</option>{data.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></Field>}</Data>
      {person && <Data query={teamBalances}>{({ data }) => <Table headings={[translate("Jenis"),translate("Tahun"),translate("Hak"),translate("Digunakan"),translate("Sisa")]} numeric={[1,2,3,4]} rows={data.map((item) => ({ id: item.leave_type_id, cells: [
        types.data?.data.find((entry) => entry.id === item.leave_type_id)?.name ?? 'Cuti', item.year, item.entitled, item.used, item.remaining,
      ] }))} />}</Data>}
    </section>}
    {view === 'inbox' && <section className="panel section"><div className="section-head"><h2>{employeeView ? 'Riwayat pengajuan' : 'Kotak masuk persetujuan'}</h2></div>
      <div className="filters"><Field label={translate("Status")}><select value={status} onChange={(e) => { setStatus(e.target.value); setSelected([]) }}><option value="">{translate("Semua status")}</option>{['menunggu','disetujui','ditolak','dibatalkan'].map((value) => <option key={value}>{value}</option>)}</select></Field></div>
      {decide.error && <Failure error={decide.error} />}
      {canDecide && selected.length > 0 && <div className="actions">
        <button disabled={decide.isPending} onClick={() => { decide.reset(); setDecision({ ids: selected, action: 'approve' }) }}>{translate("Setujui")} {selected.length} {translate("pengajuan")}</button>
        <button disabled={decide.isPending} onClick={() => { decide.reset(); setDecision({ ids: selected, action: 'reject' }) }}>{translate("Tolak")} {selected.length} {translate("pengajuan")}</button>
      </div>}
      {decision && <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        const note = String(new FormData(e.currentTarget).get('note') ?? '').trim()
        decide.mutate({ ...decision, note })
      }}>
        <h3>{decision.action === 'approve' ? 'Setujui' : decision.action === 'reject' ? 'Tolak' : 'Batalkan'} {decision.ids.length} {translate("pengajuan")}</h3>
        {decision.action !== 'cancel' && <Field label={translate("Catatan untuk karyawan")} field="note" error={decide.error}><textarea name="note" required={decision.action === 'reject'} /></Field>}
        <div className="actions"><button className="primary" disabled={decide.isPending}>{translate("Konfirmasi")}</button><button type="button" onClick={() => setDecision(undefined)}>{translate("Batal")}</button></div>
      </form>}
      <ResultPages meta={requests.data?.meta} onPage={setListPage}/>
      {(!employeeView || employee_id) ? <Data query={requests}>{({ data }) => <Table
        headings={[...canDecide ? ['Pilih'] : [], employeeView ? 'Jenis cuti' : 'Karyawan', translate("Mulai"), translate("Selesai"), translate("Hari"), translate("Status"), translate("Tindakan")]}
        numeric={[canDecide ? 4 : 3]} empty={translate("Belum ada pengajuan cuti")} action={add}
        rows={data.map((item) => ({ id: item.id, cells: [
          ...canDecide ? [item.status === 'menunggu' && <label className="check"><input aria-label={`Pilih pengajuan ${item.reason}`} type="checkbox" checked={selected.includes(item.id)} onChange={() => select(item.id)} /></label>] : [],
          employeeView ? types.data?.data.find((entry) => entry.id === item.leave_type_id)?.name ?? '—'
            : <div className="stack"><strong>{people.data?.data.find((entry) => entry.id === item.employee_id)?.full_name ?? '—'}</strong><small>{item.reason}</small>{item.attachment_url && <a href={item.attachment_url} target="_blank" rel="noreferrer">{translate("Lihat lampiran")}</a>}</div>,
          date(item.start_date), date(item.end_date), item.days, <ApprovalTimeline tasks={[{id:item.id,step_order:1,status:item.status}]}/>,
          item.status === 'menunggu' && <div className="actions">
            {employeeView ? <button disabled={decide.isPending} onClick={() => setDecision({ ids: [item.id], action: 'cancel' })}>{translate("Batalkan")}</button>
              : (me.role === 'admin_hr' || me.role === 'manajer') && <>
                <button disabled={decide.isPending} onClick={() => setDecision({ ids: [item.id], action: 'approve' })}>{translate("Setujui")}</button>
                <button disabled={decide.isPending} onClick={() => setDecision({ ids: [item.id], action: 'reject' })}>{translate("Tolak")}</button>
              </>}
          </div>,
        ] }))}
      />}</Data> : <Empty title={translate("Profil belum terhubung dengan data karyawan")} />}
    </section>}
  </>
}
