import {translate as tr} from './i18n'
import { areas, EnterpriseContext, useEnterprise } from './components/enterprise-context'
import {navEnglish} from './components/nav-english'
import {FeatureGate,useFeatures} from './components/FeatureGate'
import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CalendarDays, KeyRound, ChevronDown, ChevronRight, ClipboardCheck, Clock3, FileClock, FileText, House, LayoutDashboard, LogOut, MapPin, Menu, Moon, Network, Search, Settings, Sun, UserRound, Users, Wallet } from 'lucide-react'
import { getMe, roles } from './api/session'
import { flushPunches } from './api/attendance-queue'
import { getEmployees } from './api/employees'
import { getNotifications, readNotification } from './api/notifications'
import { SessionContext, useSession } from './components/session'
import { Data, Empty, Failure, Loading, initials } from './components/ui'
import { Login } from './pages/Login'
import './components/InstallApp' // tangkap ajakan pasang aplikasi sejak awal
import { Accounts, ForcePasswordChange, MyAccountPage } from './pages/Accounts'
import { logoutSession } from './api/account'
import { date } from './format'
const AdminDashboard=lazy(()=>import('./pages/Dashboard').then(m=>({default:m.AdminDashboard})))
const EmployeeHome=lazy(()=>import('./pages/Dashboard').then(m=>({default:m.EmployeeHome})))
const Contracts=lazy(()=>import('./pages/People').then(m=>({default:m.Contracts})))
const EmployeeDetail=lazy(()=>import('./pages/People').then(m=>({default:m.EmployeeDetail})))
const Employees=lazy(()=>import('./pages/People').then(m=>({default:m.Employees})))
const Attendance=lazy(()=>import('./pages/Attendance').then(m=>({default:m.Attendance})))
const Leave=lazy(()=>import('./pages/Leave').then(m=>({default:m.Leave})))
const Locations=lazy(()=>import('./pages/Schedule').then(m=>({default:m.Locations})))
const Schedule=lazy(()=>import('./pages/Schedule').then(m=>({default:m.Schedule})))
const PayComponents=lazy(()=>import('./pages/Payroll').then(m=>({default:m.PayComponents})))
const Payroll=lazy(()=>import('./pages/Payroll').then(m=>({default:m.Payroll})))
const Payslips=lazy(()=>import('./pages/Payroll').then(m=>({default:m.Payslips})))
const Reports=lazy(()=>import('./pages/Payroll').then(m=>({default:m.Reports})))
const CompanySettings=lazy(()=>import('./pages/Organization').then(m=>({default:m.CompanySettings})))
const Organization=lazy(()=>import('./pages/Organization').then(m=>({default:m.Organization})))
const Profile=lazy(()=>import('./pages/Organization').then(m=>({default:m.Profile})))

const Flows = lazy(() => import('./pages/phase2/Approvals').then((module) => ({ default: module.Flows })))
const Inbox = lazy(() => import('./pages/phase2/Approvals').then((module) => ({ default: module.Inbox })))
const Recruitment = lazy(() => import('./pages/phase2/Recruitment').then((module) => ({ default: module.Recruitment })))
const Careers = lazy(() => import('./pages/phase2/Recruitment').then((module) => ({ default: module.Careers })))
const EmployeeRequests = lazy(() => import('./pages/phase2/Requests').then((module) => ({ default: module.EmployeeRequests })))
const Overtime = lazy(() => import('./pages/phase2/Requests').then((module) => ({ default: module.Overtime })))
const Finance = lazy(() => import('./pages/phase2/Requests').then((module) => ({ default: module.Finance })))
const Assets = lazy(() => import('./pages/phase2/Operations').then((module) => ({ default: module.Assets })))
const Onboarding = lazy(() => import('./pages/phase2/Operations').then((module) => ({ default: module.Onboarding })))
const Offboarding = lazy(() => import('./pages/phase2/Operations').then((module) => ({ default: module.Offboarding })))
const Taxes = lazy(() => import('./pages/phase2/Operations').then((module) => ({ default: module.Taxes })))
const Documents = lazy(() => import('./pages/phase2/Operations').then((module) => ({ default: module.Documents })))
const Team = lazy(() => import('./pages/phase2/Team').then((module) => ({ default: module.Team })))

const Projects=lazy(()=>import('./pages/Modules').then(m=>({default:m.Projects})))
const VariablePay=lazy(()=>import('./pages/Modules').then(m=>({default:m.VariablePay})))
const Credentials=lazy(()=>import('./pages/Modules').then(m=>({default:m.Credentials})))
const OwnerAnalytics=lazy(()=>import('./pages/Modules').then(m=>({default:m.OwnerAnalytics})))
const Policies=lazy(()=>import('./pages/Policies').then(m=>({default:m.Policies})))
const Kiosk=lazy(()=>import('./pages/Kiosk').then(m=>({default:m.Kiosk})))
const QrAttendance=lazy(()=>import('./pages/Kiosk').then(m=>({default:m.QrAttendance})))
const Vana=lazy(()=>import('./pages/phase3/Vana').then(module=>({default:module.Vana})))
const VanaPanel=lazy(()=>import('./pages/phase3/Vana').then(module=>({default:module.VanaPanel})))
const Radar=lazy(()=>import('./pages/phase3/Performance').then(module=>({default:module.Radar})))
const Performance=lazy(()=>import('./pages/phase3/Performance').then(module=>({default:module.Performance})))
const DailyReports=lazy(()=>import('./pages/phase3/Daily').then(module=>({default:module.DailyReports})))
const MyKpi=lazy(()=>import('./pages/phase3/Daily').then(module=>({default:module.MyKpi})))
const Learning=lazy(()=>import('./pages/phase3/Learning').then(module=>({default:module.Learning})))
const Engagement=lazy(()=>import('./pages/phase3/Engagement').then(module=>({default:module.Engagement})))
const WalletPage=lazy(()=>import('./pages/phase3/Finance').then(module=>({default:module.WalletPage})))
const Nonprofit=lazy(()=>import('./pages/phase3/Finance').then(module=>({default:module.Nonprofit})))
const Consolidation=lazy(()=>import('./pages/enterprise/Analytics').then(m=>({default:m.Consolidation})))
const Analytics=lazy(()=>import('./pages/enterprise/Analytics').then(m=>({default:m.Analytics})))
const Integrations=lazy(()=>import('./pages/enterprise/Access').then(m=>({default:m.Integrations})))
const Roles=lazy(()=>import('./pages/enterprise/Access').then(m=>({default:m.Roles})))
const Audit=lazy(()=>import('./pages/enterprise/Governance').then(m=>({default:m.Audit})))
const Privacy=lazy(()=>import('./pages/enterprise/Governance').then(m=>({default:m.Privacy})))
const Sso=lazy(()=>import('./pages/enterprise/Access').then(m=>({default:m.Sso})))
const Brand=lazy(()=>import('./pages/enterprise/Settings').then(m=>({default:m.Brand})))
const Developer=lazy(()=>import('./pages/enterprise/Settings').then(m=>({default:m.Developer})))
const adminLinks = [
  ...areas.map(([path,title])=>({path,title,group:"Enterprise",phase2:false,icon:Settings,restricted:true,hrOnly:!["konsolidasi","analitik"].includes(path)})),
  { path: '', title: 'Ringkasan', icon: LayoutDashboard, group: 'Utama' },
  { path: 'analitik-pemilik', title: 'Analitik Pemilik', icon: LayoutDashboard, group: 'Utama', restricted: true },
  { path: 'karyawan', title: 'Karyawan', icon: Users, group: 'Organisasi' },
  { path: 'struktur', title: 'Struktur organisasi', icon: Network, group: 'Organisasi' },
  { path: 'kontrak', title: 'Kontrak kerja', icon: FileClock, group: 'Organisasi' },
  { path: 'lokasi', title: 'Lokasi kerja', icon: MapPin, group: 'Organisasi' },
  { path: 'pengguna', title: 'Akun pengguna', icon: KeyRound, group: 'Organisasi', restricted: true },
  { path: 'proyek', title: 'Proyek dan program', icon: Network, group: 'Organisasi', restricted: true },
  { path: 'lisensi', title: 'Lisensi profesi', icon: FileClock, group: 'Organisasi', restricted: true },
  { path: 'jadwal', title: 'Jadwal dan sif', icon: CalendarDays, group: 'Operasional' },
  { path: 'kehadiran', title: 'Kehadiran', icon: Clock3, group: 'Operasional' },
  { path: 'cuti', title: 'Cuti dan izin', icon: ClipboardCheck, group: 'Operasional' },
  { path: 'penggajian', title: 'Penggajian', icon: Wallet, group: 'Keuangan', restricted: true },
  { path: 'komponen-gaji', title: 'Komponen gaji', icon: FileText, group: 'Keuangan', restricted: true },
  { path: 'upah-variabel', title: 'Upah variabel', icon: Wallet, group: 'Keuangan', restricted: true },
  { path: 'laporan', title: 'Laporan', icon: FileText, group: 'Keuangan', restricted: true },
  { path: 'pengaturan', title: 'Pengaturan', icon: Settings, group: 'Keuangan', restricted: true },
  { path: 'alur', title: 'Alur persetujuan', icon: Network, group: 'Layanan HR', restricted: true, phase2: true },
  { path: 'persetujuan', title: 'Kotak masuk persetujuan', icon: ClipboardCheck, group: 'Layanan HR', restricted: false, phase2: true },
  { path: 'lembur', title: 'Rekap lembur', icon: Clock3, group: 'Layanan HR', restricted: false, phase2: true },
  { path: 'rekrutmen', title: 'Rekrutmen', icon: Users, group: 'Layanan HR', restricted: true, phase2: true },
  { path: 'onboarding', title: 'Onboarding', icon: UserRound, group: 'Layanan HR', restricted: true, phase2: true },
  { path: 'klaim', title: 'Reimbursement dan kasbon', icon: Wallet, group: 'Layanan HR', restricted: true, phase2: true },
  { path: 'aset', title: 'Inventaris aset', icon: FileText, group: 'Layanan HR', restricted: true, phase2: true },
  { path: 'offboarding', title: 'Offboarding', icon: LogOut, group: 'Layanan HR', restricted: true, phase2: true },
  { path: 'pajak', title: 'Ekspor Coretax', icon: FileText, group: 'Layanan HR', restricted: true, phase2: true },
  { path: 'dokumen', title: 'Dokumen dan tanda tangan', icon: FileText, group: 'Layanan HR', restricted: true, phase2: true },
  { path:'radar',title:'Radar kepatuhan',icon:FileClock,group:'Pengembangan',hrOnly:true },
  { path:'kinerja',title:'Kinerja',icon:ClipboardCheck,group:'Pengembangan',hrOnly:true },
  { path:'laporan-harian',title:'Laporan harian',icon:FileText,group:'Pengembangan' },
  { path:'kebijakan',title:'Peraturan dan SOP',icon:FileText,group:'Pengembangan' },
  { path:'belajar',title:'Belajar',icon:FileText,group:'Pengembangan' },
  { path:'engagement',title:'Ruang bersama',icon:Users,group:'Pengembangan' },
  { path:'nirlaba',title:'Program nirlaba',icon:House,group:'Pengembangan',hrOnly:true },
]
// Istilah menu "Karyawan" sesuai jenis organisasi (dipilih Pemilik di Pengaturan).
const ORG_TERMS: Record<string, string> = { sekolah: 'Guru dan staf', klinik: 'Tenaga kesehatan dan staf', yayasan: 'Pengurus dan staf', koperasi: 'Pengurus dan karyawan' }
const appLinks = [
  { path: '', title: 'Beranda', icon: House },
  { path: 'kehadiran', title: 'Absen', icon: Clock3 },
  { path: 'cuti', title: 'Pengajuan', icon: ClipboardCheck },
  { path: 'slip-gaji', title: 'Slip', icon: Wallet },
  { path:'vana',title:'Vana',icon:Search },
  { path: 'profil', title: 'Profil', icon: UserRound },
]

function Notices() {
  const query = useQuery({ queryKey: ['notifications'], queryFn: getNotifications })
  const client = useQueryClient()
  const read = useMutation({ mutationFn: readNotification, onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }) })
  return <details className="popup"><summary className="icon-button" aria-label={tr("Notifikasi")}><Bell size={20} />{query.data?.data.some((item) => !item.read) && <i className="dot" />}</summary>
    <div className="popover panel section"><h2>Notifikasi</h2>{read.error && <Failure error={read.error} />}
      <Data query={query}>{({ data }) => data.length ? data.map((item) => <div className="notice" key={item.id}>
        <strong>{item.link && /^\/(app|admin)\/[a-z0-9/-]*$/.test(item.link) ? <Link to={item.link}>{item.title}</Link> : item.title}</strong><p>{item.body}</p>
        {!item.read && <button disabled={read.isPending} onClick={() => read.mutate(item.id)}>Tandai dibaca</button>}
      </div>) : <Empty title="Tidak ada notifikasi" />}</Data>
    </div>
  </details>
}

function GlobalSearch() {
  const {scope}=useEnterprise()
  const [value, setValue] = useState('')
  const navigate = useNavigate()
  const query = useQuery({ queryKey: ['global-search',scope,value], queryFn: () => getEmployees({ entity_id:scope, search: value.trim() }), enabled: value.trim().length >= 2 })
  return <div className="global-search">
    <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) navigate('/admin/karyawan/' + (query.data?.data[0]?.id ?? '')); setValue('') }}>
      <div className="search"><Search size={18} /><input value={value} onChange={(e) => setValue(e.target.value)} placeholder={tr("Cari karyawan…")} aria-label={tr("Cari karyawan")} onKeyDown={(e) => { if (e.key === 'Escape') setValue('') }} /></div>
    </form>
    {value.trim().length >= 2 && <div className="popover panel section"><Data query={query}>{({ data }) => data.length ? data.slice(0, 5).map((item) => <Link className="search-result" key={item.id} to={`/admin/karyawan/${item.id}`} onClick={() => setValue('')}>{item.full_name} <small>{item.employee_no}</small></Link>) : <Empty title="Karyawan tidak ditemukan" />}</Data></div>}
  </div>
}

function Layout({ mobile, logout }: { mobile?: boolean; logout: () => void }) {
  const me = useSession()
  const navigate=useNavigate()
  const [scope,setScope]=useState('all')
  const [language,setLanguage]=useState(()=>localStorage.getItem('svana_language')||'id')
  const translate=(value:string)=>language==='en'?(areas.find(a=>a[1]===value)?.[2]??navEnglish[value]??value):value
  const entities=useQuery({queryKey:['enterprise','entities'],queryFn:async()=>(await import('./api/enterprise')).getEntities(),enabled:!mobile&&me.role!=='manajer'})
  const brand=useQuery({queryKey:['enterprise','branding'],queryFn:async()=>(await import('./api/enterprise')).getBrand()})
  useEffect(()=>{document.documentElement.lang=language;localStorage.setItem('svana_language',language)},[language])
  useEffect(()=>{
    if(brand.data)document.documentElement.style.setProperty('--brand',brand.data.primary_color)
    return ()=>{document.documentElement.style.removeProperty('--brand')}
  },[brand.data])
  const [collapsed, setCollapsed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [dark, setDark] = useState(() => localStorage.getItem('svana_theme') === 'gelap')
  const path = useLocation().pathname.split('/')[2] ?? ''
  const features=useFeatures()
  const term = ORG_TERMS[me.company.org_type ?? '']
  const links = adminLinks.map((item) => item.path === 'karyawan' && term ? { ...item, title: term } : item).filter((item) => (!item.hrOnly || me.role==='admin_hr') && (item.path!=='nirlaba'||features.data?.nonprofit_mode) && (!item.restricted || me.role !== 'manajer') && (!item.phase2 || me.role !== 'owner' || ['pajak','persetujuan','lembur'].includes(item.path)))
  const active = links.find((item) => item.path === path)
  function toggleTheme() {
    document.documentElement.dataset.theme = dark ? 'terang' : 'gelap'
    localStorage.setItem('svana_theme', dark ? 'terang' : 'gelap')
    setDark(!dark)
  }
  const themeToggle = <button className="icon-button" onClick={toggleTheme} aria-label={dark ? 'Gunakan tema terang' : 'Gunakan tema gelap'}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
  return <EnterpriseContext.Provider value={{scope,language}}><div className={mobile ? 'employee-shell' : `admin-shell ${collapsed ? 'collapsed' : ''}`}>
    <a className="skip" href="#main">Lewati ke konten</a>
    {!mobile && <aside className={`sidebar ${expanded ? 'expanded' : ''}`}>
      <Link className="brand" to="/admin" onClick={() => setExpanded(false)}><img src={brand.data?.logo_url??"/icon-192.png"} alt="" /><span>SVANA<small>{tr("Ruang kerja HR")}</small></span></Link>
      <nav aria-label={tr("Menu admin")}>{[...new Set(links.map((item) => item.group))].map((group) => <div className="nav-group" key={group}><p>{translate(group)}</p>
        {links.filter((item) => item.group === group).map(({ path, title, icon: Icon }) => <NavLink key={path} end={!path} aria-label={translate(title)} title={translate(title)} to={path ? `/admin/${path}` : '/admin'} onClick={() => setExpanded(false)}><Icon size={19} /><span>{translate(title)}</span></NavLink>)}
      </div>)}</nav>
      <div className="sidebar-footer"><img src="/vana.png" alt="" /><span><strong>Vana</strong><small>Asisten Svana</small></span></div>
    </aside>}
    <header className="topbar">
      {mobile ? <Link to="/app" className="brand"><img src={brand.data?.logo_url??"/icon-192.png"} alt="" /><span>SVANA</span></Link> : <>
        <button className="icon-button desktop-toggle" aria-label={collapsed ? 'Bentangkan sidebar' : 'Ciutkan sidebar'} onClick={() => setCollapsed(!collapsed)}><Menu size={20} /></button>
        <button className="icon-button mobile-toggle" aria-label={tr("Menu admin")} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><Menu size={20} /></button>
        <GlobalSearch />{me.role!=='manajer'&&<select className="scope-select" aria-label={translate('Entitas')} value={scope} onChange={e=>{setScope(e.target.value);if(!["konsolidasi","analitik","audit","karyawan"].includes(path))navigate("/admin/konsolidasi")}}><option value="all">{translate('Semua entitas')}</option>{entities.data?.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select>}
      </>}
      {!mobile && me.role === 'manajer' && <Link className="arrow-link" to="/app/tim">Tim saya</Link>}
      <div className="top-actions"><select className="language-select" aria-label="Bahasa / Language" value={language} onChange={e=>{localStorage.setItem('svana_language',e.target.value);setLanguage(e.target.value)}}><option value="id">ID</option><option value="en">EN</option></select>{!mobile && <Suspense fallback={null}><VanaPanel/></Suspense>}{themeToggle}<Notices />{!mobile && <details className="popup"><summary className="profile-menu"><span className="avatar">{initials(me.full_name)}</span><span><strong>{me.full_name}</strong><small>{roles[me.role]}</small></span><ChevronDown size={16} /></summary>
        <div className="popover panel profile-options stack"><Link className="button" to="/admin/akun"><KeyRound size={17} /> {tr("Akun saya")}</Link><button onClick={logout}><LogOut size={17} /> Keluar</button></div>
      </details>}</div>
    </header>
    <main id="main" className="content">
      {!mobile && <nav className="breadcrumb" aria-label="Breadcrumb"><Link to="/admin">Admin</Link><ChevronRight size={14} /><span aria-current="page">{translate(active?.title ?? 'Ringkasan')}</span></nav>}
      <PlanNotice />
      <Suspense fallback={<Loading />}><Outlet key={scope+'-'+language} /></Suspense>
    </main>
    {mobile && <nav className="bottom-nav" aria-label={tr("Menu karyawan")}>{(me.role === 'manajer' ? [...appLinks, { path: 'tim', title: 'Tim', icon: Users }] : appLinks).map(({ path, title, icon: Icon }) => <NavLink key={path} end={!path} to={path ? `/app/${path}` : '/app'}><Icon size={21} /><span>{translate(title)}</span></NavLink>)}</nav>}
  </div></EnterpriseContext.Provider>
}

function AttendanceSync() {
  const me = useSession()
  const client = useQueryClient()
  useEffect(() => {
    if (me.role !== 'karyawan' || !me.employee_id || typeof indexedDB === 'undefined') return
    const employee = me.employee_id
    const sync = () => {
      if (navigator.onLine) void flushPunches(employee).then(() => {
        void client.invalidateQueries({ queryKey: ['attendance'] })
        void client.invalidateQueries({ queryKey: ['pending-punches', employee] })
      }).catch(() => undefined)
    }
    sync()
    window.addEventListener('online', sync)
    return () => window.removeEventListener('online', sync)
  }, [client, me.employee_id, me.role])
  return null
}

/** Pengingat masa langganan (mode langganan saja). Paket habis: data tetap bisa dilihat, tidak bisa diubah. */
function PlanNotice() {
  const { company, role } = useSession()
  if (!company.plan || company.plan === 'mandiri') return null
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
  const soon = new Date(Date.now() + 7 * 3600_000 + 7 * 86_400_000).toISOString().slice(0, 10)
  const ended = company.plan === 'berhenti' || (!!company.plan_until && company.plan_until < today)
  if (!ended && !(company.plan_until && company.plan_until <= soon)) return null
  const who = role === 'owner' || role === 'admin_hr' ? tr('Hubungi penyedia untuk memperpanjang.') : tr('Hubungi Admin HR.')
  return <section className="panel section" role="status">
    <strong>{ended ? tr('Masa langganan berakhir.') : `${tr(company.plan === 'uji_coba' ? 'Masa uji coba berakhir' : 'Masa langganan berakhir')} ${date(company.plan_until!)}.`}</strong>
    <p>{ended ? tr('Data tetap bisa dilihat dan diunduh, tetapi tidak bisa diubah.') : ''} {who}</p>
  </section>
}

function Session() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [token, setToken] = useState(() => localStorage.getItem('hris_token'))
  const query = useQuery({ queryKey: ['session', token], queryFn: getMe, enabled: !!token, retry: false })
  // Tetap di alamat yang dibuka (mis. tautan QR absen), bukan selalu ke beranda.
  function login(value: string) { localStorage.setItem('hris_token', value); setToken(value); navigate(window.location.pathname + window.location.search, { replace: true }) }
  function logout() { void logoutSession(); localStorage.removeItem('hris_token'); setToken(null); client.clear(); navigate('/login', { replace: true }) }
  if (!token) return <Login onLogin={login} />
  if (query.isPending) return <main className="section"><Loading /></main>
  if (query.error) return <main className="section"><Failure error={query.error} retry={() => void query.refetch()} /><button onClick={logout}>Kembali ke halaman masuk</button></main>
  const me = query.data
  if (me.must_change_password) return <ForcePasswordChange me={me} logout={logout} onDone={() => void query.refetch()} />
  const home = me.role === 'karyawan' ? '/app' : '/admin'
  return <SessionContext.Provider value={me}><AttendanceSync /><Routes>
    {!['karyawan','manajer'].includes(me.role) && <Route path="/app/absen-qr" element={<main className="content"><QrAttendance /></main>} />}
    <Route path="/admin" element={me.role !== 'karyawan' ? <Layout logout={logout} /> : <Navigate replace to={home} />}>
      {me.role!=="manajer"&&<><Route path="konsolidasi" element={<Consolidation/>}/><Route path="analitik" element={<Analytics/>}/></>}
      {me.role==="admin_hr"&&<><Route path="integrasi" element={<Integrations/>}/><Route path="peran" element={<Roles/>}/><Route path="audit" element={<Audit/>}/><Route path="privasi" element={<Privacy/>}/><Route path="sso" element={<Sso/>}/><Route path="branding" element={<Brand/>}/><Route path="pengembang" element={<Developer/>}/></>}
      {me.role==='admin_hr' && <><Route path="radar" element={<Radar/>}/><Route path="kinerja" element={<Performance/>}/><Route path="nirlaba" element={<FeatureGate flag="nonprofit_mode" home="/admin"><Nonprofit/></FeatureGate>}/></>}
      <Route path="belajar" element={<Learning/>}/><Route path="engagement" element={<Engagement admin/>}/><Route path="laporan-harian" element={<DailyReports admin/>}/><Route path="kebijakan" element={<Policies/>}/>
      <Route index element={<AdminDashboard />} /><Route path="karyawan" element={<Employees />} /><Route path="karyawan/:id" element={<EmployeeDetail />} />
      <Route path="struktur" element={<Organization />} /><Route path="akun" element={<MyAccountPage />} />{me.role !== 'manajer' && <Route path="pengguna" element={<Accounts />} />}<Route path="kontrak" element={<Contracts />} /><Route path="lokasi" element={<Locations />} />
      <Route path="jadwal" element={<Schedule />} /><Route path="kehadiran" element={<Attendance />} /><Route path="cuti" element={<Leave />} />
      {me.role === 'admin_hr' && <Route path="alur" element={<Flows />} />}
      {me.role !== 'karyawan' && <Route path="persetujuan" element={<Inbox />} />}
      {me.role !== 'karyawan' && <Route path="lembur" element={<Overtime />} />}
      {me.role === 'admin_hr' && <Route path="rekrutmen" element={<Recruitment />} />}
      {me.role === 'admin_hr' && <Route path="onboarding" element={<Onboarding />} />}
      {me.role === 'admin_hr' && <Route path="klaim" element={<Finance />} />}
      {me.role === 'admin_hr' && <Route path="aset" element={<Assets />} />}
      {me.role === 'admin_hr' && <Route path="offboarding" element={<Offboarding />} />}
      {me.role !== 'manajer' && <Route path="pajak" element={<Taxes />} />}
      {me.role === 'admin_hr' && <Route path="dokumen" element={<Documents />} />}
      {me.role !== 'manajer' && <>
        <Route path="penggajian" element={<Payroll />} /><Route path="komponen-gaji" element={<PayComponents />} />
        <Route path="laporan" element={<Reports />} /><Route path="pengaturan" element={<CompanySettings />} />
        <Route path="analitik-pemilik" element={<OwnerAnalytics />} /><Route path="proyek" element={<Projects />} /><Route path="lisensi" element={<Credentials />} /><Route path="upah-variabel" element={<VariablePay />} />
      </>}
    </Route>
    <Route path="/app" element={['karyawan','manajer'].includes(me.role) ? <Layout mobile logout={logout} /> : <Navigate replace to={home} />}>
      <Route path="privasi" element={<Privacy personal/>}/><Route path="vana" element={<Vana/>}/><Route path="laporan" element={<DailyReports/>}/><Route path="kpi" element={<MyKpi/>}/><Route path="absen-qr" element={<QrAttendance/>}/><Route path="kebijakan" element={<Policies/>}/><Route path="belajar" element={<Learning/>}/><Route path="engagement" element={<Engagement/>}/><Route path="dompet" element={<FeatureGate flag="wallet_enabled" home="/app"><WalletPage/></FeatureGate>}/>
      <Route index element={<EmployeeHome />} /><Route path="kehadiran" element={<Attendance employeeView />} /><Route path="cuti" element={<Leave employeeView />} />
      <Route path="layanan" element={<EmployeeRequests />} /><Route path="onboarding" element={<Onboarding personal />} /><Route path="offboarding" element={<Offboarding personal />} /><Route path="dokumen" element={<Documents personal />} />
      {me.role === 'manajer' && <Route path="tim" element={<Team />} />}
      <Route path="jadwal" element={<Schedule employeeView />} /><Route path="slip-gaji" element={<Payslips />} /><Route path="profil" element={<Profile logout={logout} />} />
    </Route>
    <Route path="*" element={<Navigate replace to={home} />} />
  </Routes></SessionContext.Provider>
}

export function App() { return <BrowserRouter><Suspense fallback={<Loading />}><Routes><Route path="/karier/:jobId?" element={<Careers />} /><Route path="/kiosk" element={<Kiosk />} /><Route path="*" element={<Session />} /></Routes></Suspense></BrowserRouter> }
