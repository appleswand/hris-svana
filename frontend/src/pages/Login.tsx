import { translate } from '../i18n'
import { useState } from 'react'
import { Button } from '../components/ui/button'
import { ArrowRight, Building2, CalendarDays, ShieldCheck, Users } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMock } from '../api/client'
import { roles } from '../api/session'
import { Field } from '../components/ui'
import type { Role } from '../types'

const loginSchema = z.object({ role: z.enum(['karyawan', 'manajer', 'admin_hr', 'owner']), token: z.string() })

export function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const { register, handleSubmit, formState, setError } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema), defaultValues: { role: 'admin_hr', token: '' },
  })
  const [language,setLanguage]=useState(()=>localStorage.getItem("svana_language")??"id")
  const [show, setShow] = useState(false)
  return <main className="login">
    <aside className="login-aside">
      <div className="brand"><img src="/icon-192.png" alt="" /><span>{translate("SVANA")}</span></div>
      <div className="login-intro"><h1>{translate("Satu ruang untuk mengelola SDM.")}</h1><p>{translate("Kelola kehadiran, cuti, dan penggajian Yayasan Sava Vana Nawa.")}</p>
        <div className="login-features"><span><Users size={21} /> {translate("Data karyawan")}</span><span><CalendarDays size={21} /> {translate("Jadwal dan kehadiran")}</span><span><ShieldCheck size={21} /> {translate("Penggajian")}</span></div>
      </div>
    </aside>
    <section className="login-body"><div className="login-form">
      <span className="icon-tile blue"><Building2 size={23} /></span>
      <select aria-label="Bahasa / Language" value={language} onChange={e=>{localStorage.setItem("svana_language",e.target.value);document.documentElement.lang=e.target.value;setLanguage(e.target.value)}}><option value="id">Bahasa Indonesia</option><option value="en">English</option></select><h2>{translate("Masuk ke Svana")}</h2><p>{translate(useMock ? 'Pilih peran Anda untuk membuka ruang kerja demo.' : 'Masukkan token akses organisasi Anda.')}</p>
      <form className="stack" onSubmit={handleSubmit(({ role, token }) => {
        if (!useMock && !token.trim()) return setError('token', { message: 'Token akses wajib diisi.' })
        onLogin(useMock ? `demo:${role}` : token.trim())
      })}>
        {useMock ? <Field label={translate("Peran")}><select {...register('role')}>{Object.entries(roles).map(([value, label]) => <option key={value} value={value as Role}>{translate(label)}</option>)}</select></Field>
          : <><Field label={translate("Token akses")}><input {...register('token')} type={show ? 'text' : 'password'} autoComplete="off" required /></Field>
            <button type="button" onClick={() => setShow(!show)}>{show ? 'Sembunyikan token' : 'Tampilkan token'}</button>
            {formState.errors.token && <p className="field-error" role="alert">{formState.errors.token.message}</p>}</>}
        <Button type="submit">{translate("Masuk")} <ArrowRight size={18} /></Button>
      </form>
    </div></section>
  </main>
}
