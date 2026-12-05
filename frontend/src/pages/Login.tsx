import { translate } from '../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '../components/ui/button'
import { ArrowRight, CalendarDays, Eye, EyeOff, ShieldCheck, Users } from 'lucide-react'
import { useMock } from '../api/client'
import { roles } from '../api/session'
import { loginWithPassword, signupCompany } from '../api/account'
import { ORG_LABELS } from '../org'
import { Failure, Field } from '../components/ui'
import type { OrgType, Role } from '../types'

const signupOpen = import.meta.env.VITE_SIGNUP_ENABLED === 'true'

export function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [language, setLanguage] = useState(() => localStorage.getItem('svana_language') ?? 'id')
  const [mode, setMode] = useState<'sandi' | 'token' | 'daftar'>('sandi')
  const [show, setShow] = useState(false)
  const [role, setRole] = useState<Role>('admin_hr')
  const [login, setLogin] = useState('')
  const [secret, setSecret] = useState('')
  const [tokenError, setTokenError] = useState('')
  const signIn = useMutation({ mutationFn: () => loginWithPassword(login.trim(), secret), onSuccess: (data) => onLogin(data.token) })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (useMock) return onLogin(`demo:${role}`)
    if (mode === 'token') {
      if (!secret.trim()) return setTokenError(translate('Token akses wajib diisi.'))
      return onLogin(secret.trim())
    }
    signIn.mutate()
  }
  const reveal = <button type="button" className="login-switch" onClick={() => setShow(!show)}>
    {show ? <EyeOff size={16} /> : <Eye size={16} />} {translate(show ? 'Sembunyikan' : 'Tampilkan')}</button>

  return <main className="login">
    <aside className="login-aside">
      <div className="brand"><img src="/logo.png" alt="" /><span>{translate('SVANA')}<small>HRIS</small></span></div>
      <div className="login-intro"><h1>{translate('Satu ruang untuk mengelola SDM.')}</h1><p>{translate('Kehadiran, cuti, penggajian, dan layanan karyawan dalam satu aplikasi.')}</p>
        <div className="login-features"><span><Users size={21} /> {translate('Data karyawan')}</span><span><CalendarDays size={21} /> {translate('Jadwal dan kehadiran')}</span><span><ShieldCheck size={21} /> {translate('Penggajian')}</span></div>
      </div>
    </aside>
    <section className="login-body"><div className="login-form">
      <img src="/logo.png" width="48" height="48" alt="SVANA" />
      <select aria-label="Bahasa / Language" value={language} onChange={(e) => { localStorage.setItem('svana_language', e.target.value); document.documentElement.lang = e.target.value; setLanguage(e.target.value) }}><option value="id">Bahasa Indonesia</option><option value="en">English</option></select>
      {mode === 'daftar' ? <SignupForm onLogin={onLogin} back={() => setMode('sandi')} /> : <>
      <h2>{translate('Masuk ke Svana')}</h2>
      <p>{translate(useMock ? 'Pilih peran Anda untuk membuka ruang kerja demo.' : mode === 'sandi' ? 'Masukkan email atau nomor WhatsApp dan kata sandi Anda.' : 'Masukkan token akses organisasi Anda.')}</p>
      <form className="stack" onSubmit={submit}>
        {useMock ? <Field label="Peran"><select value={role} onChange={(e) => setRole(e.target.value as Role)}>{Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{translate(label)}</option>)}</select></Field>
          : mode === 'sandi' ? <>
            <Field label="Email atau nomor WhatsApp"><input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" inputMode="email" required /></Field>
            <Field label="Kata sandi"><input value={secret} onChange={(e) => setSecret(e.target.value)} type={show ? 'text' : 'password'} autoComplete="current-password" required /></Field>
            {reveal}
            {signIn.error && <Failure error={signIn.error} />}
          </> : <>
            <Field label="Token akses"><input value={secret} onChange={(e) => { setSecret(e.target.value); setTokenError('') }} type={show ? 'text' : 'password'} autoComplete="off" required /></Field>
            {reveal}
            {tokenError && <p className="field-error" role="alert">{tokenError}</p>}
          </>}
        <Button type="submit" disabled={signIn.isPending}>{translate(signIn.isPending ? 'Memeriksa…' : 'Masuk')} <ArrowRight size={18} /></Button>
        {!useMock && <button type="button" className="login-switch" onClick={() => { setMode(mode === 'sandi' ? 'token' : 'sandi'); setSecret(''); signIn.reset() }}>
          {translate(mode === 'sandi' ? 'Masuk dengan token akses' : 'Masuk dengan email atau WhatsApp')}</button>}
        {!useMock && signupOpen && <button type="button" className="login-switch" onClick={() => setMode('daftar')}>{translate('Belum punya akun? Daftar organisasi baru')}</button>}
      </form></>}
    </div></section>
  </main>
}

/** Pendaftaran mandiri: membuat organisasi baru dengan masa uji coba. */
function SignupForm({ onLogin, back }: { onLogin: (token: string) => void; back: () => void }) {
  const signup = useMutation({ mutationFn: signupCompany, onSuccess: (data) => onLogin(data.token) })
  return <>
    <h2>{translate('Daftar organisasi baru')}</h2>
    <p>{translate('Anda menjadi Pemilik akun. Masa uji coba dimulai hari ini.')}</p>
    <form className="stack" onSubmit={(e) => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      signup.mutate({ company_name: String(data.get('company_name')).trim(), owner_name: String(data.get('owner_name')).trim(), org_type: String(data.get('org_type')) as OrgType,
        owner_login: String(data.get('owner_login')).trim(), owner_password: String(data.get('owner_password')) })
    }}>
      <Field label="Nama organisasi" field="company_name" error={signup.error}><input name="company_name" required maxLength={120} /></Field>
      <Field label="Jenis organisasi" field="org_type" error={signup.error}><select name="org_type" defaultValue="umum">
        {Object.entries(ORG_LABELS).map(([value, label]) => <option key={value} value={value}>{translate(label)}</option>)}</select></Field>
      <Field label="Nama Anda" field="owner_name" error={signup.error}><input name="owner_name" required autoComplete="name" /></Field>
      <Field label="Email atau nomor WhatsApp" field="owner_login" error={signup.error}><input name="owner_login" required autoComplete="username" inputMode="email" /></Field>
      <Field label="Kata sandi (min. 8 karakter)" field="owner_password" error={signup.error}><input name="owner_password" type="password" required minLength={8} autoComplete="new-password" /></Field>
      {signup.error && <Failure error={signup.error} />}
      <Button type="submit" disabled={signup.isPending}>{translate(signup.isPending ? 'Membuat akun…' : 'Daftar')} <ArrowRight size={18} /></Button>
      <button type="button" className="login-switch" onClick={back}>{translate('Sudah punya akun? Masuk')}</button>
    </form>
  </>
}
