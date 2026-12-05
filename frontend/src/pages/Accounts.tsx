import { translate } from '../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, LogOut, UserPlus } from 'lucide-react'
import { changePassword, createAccount, getAccounts, resetPassword, updateAccount, type Account, type TemporaryPassword } from '../api/account'
import { getEmployees } from '../api/employees'
import { roles } from '../api/session'
import { useSession } from '../components/session'
import { PushToggle } from '../components/PushToggle'
import { Badge, ConfirmDialog, Data, Failure, Field, Heading, Table } from '../components/ui'
import { date } from '../format'
import type { Me, Role } from '../types'

/** Form ganti kata sandi. Bila akun belum punya login, sekalian mengisi email/nomor WhatsApp. */
export function PasswordForm({ me, onDone, forced }: { me: Me; onDone?: () => void; forced?: boolean }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [login, setLogin] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const needsLogin = !me.login
  const save = useMutation({
    mutationFn: () => changePassword({ new_password: next, ...(current ? { current_password: current } : {}), ...(needsLogin && login.trim() ? { login: login.trim() } : {}) }),
    onSuccess: () => { setCurrent(''); setNext(''); setAgain(''); onDone?.() },
  })
  function submit(event: FormEvent) {
    event.preventDefault()
    setMismatch(next !== again)
    if (next === again) save.mutate()
  }
  return <form className="form-grid" onSubmit={submit}>
    {needsLogin && <Field label="Email atau nomor WhatsApp untuk masuk" field="login" error={save.error}><input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" required={forced} /></Field>}
    {!forced && me.login && <Field label="Kata sandi saat ini" field="current_password" error={save.error}><input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></Field>}
    {forced && <Field label="Kata sandi sementara" field="current_password" error={save.error}><input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></Field>}
    <Field label="Kata sandi baru (minimal 8 karakter)" field="new_password" error={save.error}><input type="password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required /></Field>
    <Field label="Ulangi kata sandi baru"><input type="password" minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required /></Field>
    {mismatch && <p className="field-error wide" role="alert">{translate('Kedua kata sandi baru belum sama.')}</p>}
    {save.error && <Failure error={save.error} />}
    {save.isSuccess && !forced && <p role="status" className="wide">{translate('Kata sandi tersimpan. Perangkat lain yang memakai akun ini otomatis keluar.')}</p>}
    <div className="actions"><button className="primary" disabled={save.isPending}><KeyRound size={17} /> {translate(save.isPending ? 'Menyimpan…' : 'Simpan kata sandi')}</button></div>
  </form>
}

/** Layar wajib setelah masuk dengan kata sandi sementara. */
export function ForcePasswordChange({ me, onDone, logout }: { me: Me; onDone: () => void; logout: () => void }) {
  return <main className="login"><section className="login-body" style={{ gridColumn: '1 / -1' }}><div className="login-form">
    <img src="/logo.png" width="48" height="48" alt="SVANA" />
    <h2>{translate('Buat kata sandi Anda')}</h2>
    <p>{translate('Anda masuk dengan kata sandi sementara. Ganti dulu dengan kata sandi milik Anda sendiri sebelum melanjutkan.')}</p>
    <PasswordForm me={me} onDone={onDone} forced />
    <button type="button" className="login-switch" onClick={logout}><LogOut size={16} /> {translate('Keluar')}</button>
  </div></section></main>
}

/** Bagian "Akun saya": info login + ganti kata sandi. */
export function MyAccount() {
  const me = useSession()
  const client = useQueryClient()
  return <section className="panel section"><h2>{translate('Akun dan kata sandi')}</h2>
    <dl className="summary"><div><dt>{translate('Masuk dengan')}</dt><dd>{me.login ?? translate('Token akses (belum ada email/WhatsApp)')}</dd></div>
      <div><dt>{translate('Peran')}</dt><dd>{translate(roles[me.role])}</dd></div></dl>
    <PasswordForm me={me} onDone={() => void client.invalidateQueries({ queryKey: ['session'] })} />
    <PushToggle />
  </section>
}

export function MyAccountPage() {
  return <><Heading title="Akun saya" description="Atur cara Anda masuk ke HRIS." /><MyAccount /></>
}

function SecretNotice({ result, onClose }: { result: TemporaryPassword; onClose: () => void }) {
  return <section className="panel section" role="status"><h2>{translate('Kata sandi sementara')}</h2>
    <p>{translate('Berikan ke pemilik akun lewat jalur pribadi (bicara langsung atau pesan pribadi). Kata sandi ini hanya tampil sekali dan wajib diganti saat pertama masuk.')}</p>
    <dl className="summary"><div><dt>{translate('Masuk dengan')}</dt><dd>{result.login}</dd></div></dl>
    <code className="temp-secret">{result.temporary_password}</code>
    <div className="actions"><button onClick={() => void navigator.clipboard?.writeText(result.temporary_password)}>{translate('Salin')}</button><button className="primary" onClick={onClose}>{translate('Sudah saya catat')}</button></div>
  </section>
}

/** Kelola akun pengguna: buat akun, atur ulang kata sandi, ubah peran, nonaktifkan. Admin HR dan Pemilik. */
export function Accounts() {
  const me = useSession()
  const client = useQueryClient()
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: getAccounts })
  const people = useQuery({ queryKey: ['employees', 'akun'], queryFn: () => getEmployees({ status: 'aktif', per_page: 100 }) })
  const [adding, setAdding] = useState(false)
  const [secret, setSecret] = useState<TemporaryPassword | null>(null)
  const [confirm, setConfirm] = useState<Account | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: ['accounts'] })
  const create = useMutation({ mutationFn: createAccount, onSuccess: (data) => { setSecret(data); setAdding(false); void refresh() } })
  const reset = useMutation({ mutationFn: resetPassword, onSuccess: (data) => { setSecret(data); void refresh() } })
  const update = useMutation({ mutationFn: ({ id, ...body }: { id: string; role?: Role; active?: boolean }) => updateAccount(id, body), onSuccess: () => { setConfirm(null); void refresh() } })
  const roleChoices = Object.entries(roles).filter(([value]) => value !== 'owner' || me.role === 'owner')
  const taken = new Set(accounts.data?.filter((item) => item.active).map((item) => item.employee_id))

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const employee = String(data.get('employee_id') ?? '')
    create.mutate({ role: data.get('role') as Role, login: String(data.get('login')), ...(employee ? { employee_id: employee } : { full_name: String(data.get('full_name')) }) })
  }

  return <><Heading title="Akun pengguna" description="Siapa saja yang bisa masuk ke HRIS dan dengan peran apa."
    action={<button className="primary" onClick={() => { create.reset(); setAdding(!adding) }}><UserPlus size={18} /> {translate(adding ? 'Batal' : 'Buat akun')}</button>} />
    {secret && <SecretNotice result={secret} onClose={() => setSecret(null)} />}
    {adding && <section className="panel section"><h2>{translate('Akun baru')}</h2>
      <p>{translate('Pilih karyawan agar akun tersambung ke datanya (absen, cuti, slip). Untuk akun tanpa data karyawan, kosongkan pilihan dan isi nama.')}</p>
      <form className="form-grid" onSubmit={add}>
        <Field label="Karyawan" field="employee_id" error={create.error}><select name="employee_id" defaultValue="">
          <option value="">{translate('— Tanpa data karyawan —')}</option>
          {people.data?.data.filter((item) => !taken.has(item.id)).map((item) => <option key={item.id} value={item.id}>{item.full_name} · {item.employee_no}</option>)}
        </select></Field>
        <Field label="Nama (bila tanpa data karyawan)" field="full_name" error={create.error}><input name="full_name" /></Field>
        <Field label="Email atau nomor WhatsApp" field="login" error={create.error}><input name="login" required autoComplete="off" /></Field>
        <Field label="Peran" field="role" error={create.error}><select name="role" defaultValue="karyawan">{roleChoices.map(([value, label]) => <option key={value} value={value}>{translate(label)}</option>)}</select></Field>
        {create.error && <Failure error={create.error} />}
        <div className="actions"><button className="primary" disabled={create.isPending}>{translate(create.isPending ? 'Membuat…' : 'Buat akun dan kata sandi sementara')}</button></div>
      </form></section>}
    {(reset.error || update.error) && <Failure error={(reset.error ?? update.error)!} />}
    <section className="panel section"><Data query={accounts} empty="Belum ada akun">{(data) => <Table
      headings={[translate('Nama'), translate('Masuk dengan'), translate('Peran'), translate('Status'), translate('Terakhir aktif'), translate('Tindakan')]}
      rows={data.map((item) => {
        const self = item.id === me.user_id
        const locked = item.role === 'owner' && me.role !== 'owner'
        return { id: item.id, cells: [
          <strong>{item.full_name}</strong>,
          item.login ?? <small>{translate('Token akses')}</small>,
          self || locked ? translate(roles[item.role]) : <select aria-label={`${translate('Peran')} ${item.full_name}`} value={item.role} disabled={update.isPending}
            onChange={(e) => update.mutate({ id: item.id, role: e.target.value as Role })}>{roleChoices.map(([value, label]) => <option key={value} value={value}>{translate(label)}</option>)}</select>,
          <Badge value={!item.active ? 'nonaktif' : item.must_change_password ? 'belum_ganti_sandi' : 'aktif'} />,
          item.last_seen_at ? date(item.last_seen_at.slice(0, 10)) : '—',
          <div className="actions">
            {!locked && item.login && item.active ? <button disabled={reset.isPending} onClick={() => reset.mutate(item.id)}>{translate('Atur ulang sandi')}</button> : null}
            {!self && !locked && <button onClick={() => item.active ? setConfirm(item) : update.mutate({ id: item.id, active: true })}>{translate(item.active ? 'Nonaktifkan' : 'Aktifkan')}</button>}
          </div>,
        ] }
      })} />}</Data></section>
    <ConfirmDialog open={!!confirm} title={translate('Nonaktifkan akun?')} busy={update.isPending}
      description={translate('Akun ini langsung keluar dari semua perangkat dan tidak bisa masuk lagi sampai diaktifkan kembali. Data karyawannya tidak terhapus.')}
      onCancel={() => setConfirm(null)} onConfirm={() => confirm && update.mutate({ id: confirm.id, active: false })} />
  </>
}
