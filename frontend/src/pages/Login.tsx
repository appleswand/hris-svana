import { translate } from '../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '../components/ui/button'
import { ArrowRight, CalendarDays, Eye, EyeOff, ShieldCheck, Users } from 'lucide-react'
import { useMock } from '../api/client'
import { roles } from '../api/session'
import { loginWithPassword } from '../api/account'
import { Failure, Field } from '../components/ui'
import type { Role } from '../types'

export function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [language, setLanguage] = useState(() => localStorage.getItem('svana_language') ?? 'id')
  const [mode, setMode] = useState<'sandi' | 'token'>('sandi')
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
      </form>
    </div></section>
  </main>
}
