import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { getEmployees } from '../api/employees'
import { createLeave, decideLeave, getBalances, getLeaves, getLeaveTypes, type LeaveInput } from '../api/leave'
import { useSession } from '../components/session'
import { Badge, Data, Empty, Failure, Field, Heading, Table } from '../components/ui'
import { date } from '../format'

export function Leave({ employeeView = false }: { employeeView?: boolean }) {
  const me = useSession()
  const client = useQueryClient()
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState(false)
  const [type, setType] = useState('')
  const [start, setStart] = useState('')
  const employee_id = employeeView ? me.employee_id ?? '' : undefined
  const types = useQuery({ queryKey: ['leave-types'], queryFn: getLeaveTypes })
  const balances = useQuery({ queryKey: ['balances', employee_id], queryFn: () => getBalances(employee_id ?? ''), enabled: !!employee_id })
  const requests = useQuery({ queryKey: ['leaves', employee_id, status], queryFn: () => getLeaves({ employee_id, status }), enabled: !employeeView || !!employee_id })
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
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' | 'cancel' }) => decideLeave(id, action, me.user_id),
    onSuccess: refresh,
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input = Object.fromEntries(['leave_type_id', 'start_date', 'end_date', 'reason'].map((key) => [key, String(form.get(key) ?? '')])) as LeaveInput
    const attachment = form.get('attachment')
    create.mutate({ input, file: attachment instanceof File && attachment.size > 0 ? attachment : undefined })
  }
  const add = employee_id && <button className="primary" onClick={() => setEditing(!editing)}><Plus size={17} /> Ajukan cuti</button>
  return <>
    <Heading title={employeeView ? 'Cuti Anda' : 'Pengajuan cuti'} description={employeeView ? 'Lihat saldo dan kelola pengajuan Anda.' : 'Tinjau permohonan cuti karyawan.'} action={add} />
    {employee_id && <section className="panel section"><h2>Saldo cuti</h2><Data query={balances}>{({ data }) => data.length
      ? <dl className="summary">{data.map((item) => <div key={item.leave_type_id}><dt>{types.data?.data.find((entry) => entry.id === item.leave_type_id)?.name ?? 'Cuti'} · {item.year}</dt><dd>{item.remaining} hari</dd></div>)}</dl>
      : <Empty title="Belum ada saldo cuti" />}</Data></section>}
    {editing && employee_id && <section className="panel section"><h2>Pengajuan baru</h2><Data query={types}>{({ data }) => <form className="form-grid" onSubmit={submit}>
      <Field label="Jenis cuti" field="leave_type_id" error={create.error}><select name="leave_type_id" value={type} onChange={(e) => setType(e.target.value)} required><option value="">Pilih jenis cuti</option>{data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Tanggal mulai" field="start_date" error={create.error}><input name="start_date" type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></Field>
      <Field label="Tanggal selesai" field="end_date" error={create.error}><input name="end_date" type="date" min={start || undefined} required /></Field>
      <Field label="Lampiran" field="attachment" error={create.error}><input name="attachment" type="file" accept="image/*,application/pdf" required={data.find((item) => item.id === type)?.requires_attachment} /></Field>
      <Field label="Alasan" field="reason" error={create.error}><textarea name="reason" required /></Field>
      {create.error && <Failure error={create.error} />}
      <div className="actions"><button className="primary" disabled={create.isPending}>Kirim pengajuan</button><button type="button" onClick={() => setEditing(false)}>Batal</button></div>
    </form>}</Data></section>}
    <section className="panel section"><div className="section-head"><h2>Riwayat pengajuan</h2></div>
      <div className="filters"><Field label="Status"><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Semua status</option>{['menunggu','disetujui','ditolak','dibatalkan'].map((value) => <option key={value}>{value}</option>)}</select></Field></div>
      {decide.error && <Failure error={decide.error} />}
      {(!employeeView || employee_id) ? <Data query={requests}>{({ data }) => <Table
        headings={[employeeView ? 'Jenis cuti' : 'Karyawan', 'Mulai', 'Selesai', 'Hari', 'Status', 'Tindakan']}
        numeric={[3]} empty="Belum ada pengajuan cuti" action={add}
        rows={data.map((item) => ({ id: item.id, cells: [
          employeeView ? types.data?.data.find((entry) => entry.id === item.leave_type_id)?.name ?? '—'
            : <div className="stack"><strong>{people.data?.data.find((entry) => entry.id === item.employee_id)?.full_name ?? '—'}</strong><small>{item.reason}</small>{item.attachment_url && <a href={item.attachment_url} target="_blank" rel="noreferrer">Lihat lampiran</a>}</div>,
          date(item.start_date), date(item.end_date), item.days, <Badge value={item.status} />,
          item.status === 'menunggu' && <div className="actions">
            {employeeView ? <button disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, action: 'cancel' })}>Batalkan</button>
              : (me.role === 'admin_hr' || me.role === 'manajer') && <>
                <button disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, action: 'approve' })}>Setujui</button>
                <button disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, action: 'reject' })}>Tolak</button>
              </>}
          </div>,
        ] }))}
      />}</Data> : <Empty title="Profil belum terhubung dengan data karyawan" />}
    </section>
  </>
}
