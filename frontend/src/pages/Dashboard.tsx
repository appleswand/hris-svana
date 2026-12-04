import { translate } from '../i18n'
import {useFeatures} from '../components/FeatureGate'
import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, CalendarDays, ClipboardCheck, Clock3, FileClock, Users, Wallet, CheckCircle2, FileText, Target } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getDashboard } from '../api/dashboard'
import { getAttendance } from '../api/attendance'
import { getBalances } from '../api/leave'
import { getNotifications } from '../api/notifications'
import { useSession } from '../components/session'
import { ArrowLink, Badge, Data, Empty, Heading, Loading, StatCard } from '../components/ui'
import { getMyPayslips } from '../api/payroll'
import { getSchedules, getShifts } from '../api/schedule'
import { date, localToday, periodLabel, rupiah, time } from '../format'

const AttendanceChart = lazy(() => import('../components/AttendanceChart'))

export function AdminDashboard() {
  const me = useSession()
  const query = useQuery({ queryKey: ['dashboard'], queryFn: getDashboard })
  return <>
    <Heading title={translate("Ringkasan HR")} description={me.company.name} action={<div className="date-chip"><CalendarDays size={17} />{date(localToday())}</div>} />
    <Data query={query}>{(summary) => {
      const stats = [
        { label: 'Total karyawan', value: summary.headcount, icon: Users, tone: 'blue', caption: 'Karyawan terdaftar' },
        { label: 'Hadir hari ini', value: summary.present_today, icon: CheckCircle2, tone: 'green', caption: 'Catatan kehadiran' },
        { label: 'Terlambat', value: summary.late_today, icon: Clock3, tone: 'amber', caption: 'Kedatangan hari ini' },
        { label: 'Sedang cuti', value: summary.on_leave_today, icon: CalendarDays, tone: 'purple', caption: 'Cuti hari ini' },
      ]
      return <>
        <section aria-label={translate("Statistik hari ini")} className="stats-grid">
          {stats.map(({ label, value, icon: Icon, tone, caption }) => <StatCard key={label} label={label} value={value} icon={<Icon size={20} />} tone={tone} caption={caption} />)}
        </section>
        <Suspense fallback={<Loading />}><AttendanceChart /></Suspense>
        <div className="dashboard-grid">
          <section className="panel section"><div className="section-head"><div><h2>{translate("Perlu tindakan Anda")}</h2><p>{translate("Pengajuan dan kontrak yang perlu ditinjau")}</p></div></div>
            <Link className="dashboard-row" to="/admin/cuti"><span className="icon-tile amber"><ClipboardCheck size={19} /></span><span><strong>{translate("Menunggu persetujuan")}</strong><small>{translate("Pengajuan cuti dan koreksi absensi")}</small></span><b>{summary.pending_approvals}</b><ArrowUpRight size={17} /></Link>
            <Link className="dashboard-row" to="/admin/kontrak"><span className="icon-tile blue"><FileClock size={19} /></span><span><strong>{translate("Kontrak segera berakhir")}</strong><small>{translate("Dalam 60 hari ke depan")}</small></span><b>{summary.contracts_expiring_60d}</b><ArrowUpRight size={17} /></Link>
          </section>
          {me.role !== 'manajer' && <section className="panel section"><div className="section-head"><div><h2>{translate("Penggajian")}</h2><p>{translate("Periode berjalan")}</p></div><div className="icon-tile blue"><Wallet size={20} /></div></div>
            {summary.current_payroll ? <>
              <div className="pay-summary"><strong>{periodLabel(summary.current_payroll.period)}</strong><Badge value={summary.current_payroll.status} /></div>
              <dl className="summary"><div><dt>{translate("Karyawan")}</dt><dd>{summary.current_payroll.employee_count}</dd></div><div><dt>{translate("Total gaji bersih")}</dt><dd>{rupiah(summary.current_payroll.total_net)}</dd></div></dl>
              <ArrowLink to="/admin/penggajian">{translate("Lihat penggajian")}</ArrowLink>
            </> : <Empty title={translate("Belum ada periode penggajian")} action={<ArrowLink to="/admin/penggajian">{translate("Buka penggajian")}</ArrowLink>} />}
          </section>}
        </div>
      </>
    }}</Data>
  </>
}

export function EmployeeHome() {
  const features=useFeatures()
  const me = useSession()
  const employeeId = me.employee_id ?? ''
  const today = localToday()
  const attendance = useQuery({ queryKey: ['attendance', employeeId, today], queryFn: () => getAttendance({ employee_id: employeeId, from: today, to: today }) })
  const balances = useQuery({ queryKey: ['balances', employeeId], queryFn: () => getBalances(employeeId) })
  const slips = useQuery({ queryKey: ['my-slips', employeeId, ''], queryFn: () => getMyPayslips(employeeId), enabled: !!employeeId })
  const schedules = useQuery({ queryKey: ['schedule', today], queryFn: () => getSchedules({ from: today, to: today }) })
  const shifts = useQuery({ queryKey: ['shifts'], queryFn: getShifts })
  const shift = shifts.data?.data.find((item) => item.id === schedules.data?.data.find((entry) => entry.employee_id === employeeId)?.shift_id)
  const notices = useQuery({ queryKey: ['notifications'], queryFn: getNotifications })
  return <>
    <Heading title={`${translate("Halo")}, ${me.full_name.split(' ')[0]}`} description={date(today)} />
    <section className="panel section mobile-highlight"><div className="section-head"><div><h2>{translate("Kehadiran hari ini")}</h2>{shift && <p>{shift.name} · {shift.start_time}–{shift.end_time} {translate("WIB")}</p>}</div><Clock3 size={21} /></div>
      <Data query={attendance}>{({ data }) => data[0] ? <>
        <dl className="summary mobile-times"><div><dt>{translate("Jam masuk")}</dt><dd>{time(data[0].check_in_at)}</dd></div><div><dt>{translate("Jam pulang")}</dt><dd>{time(data[0].check_out_at)}</dd></div></dl>
        <Link className="button primary full" to="/app/kehadiran">{translate("Buka absensi")}</Link>
      </> : <Empty title={translate("Anda belum absen")} action={<Link className="button primary" to="/app/kehadiran">{translate("Catat kehadiran")}</Link>} />}</Data>
    </section>
    <nav className="panel section" aria-label={translate("Layanan karyawan")}><h2>{translate("Layanan karyawan")}</h2>
      <div className="actions">{[['belajar','Belajar'],['engagement','Ruang bersama'],...(features.data?.wallet_enabled?[['dompet','Dompet Anda']]:[]),['layanan','Ajukan permohonan'],['onboarding','Onboarding'],['offboarding','Offboarding'],['dokumen','Tanda tangan']].map(([path,title]) =>
        <Link key={path} className="button" to={'/app/'+path}>{title}</Link>)}</div></nav>
    <div className="quick-links" aria-label={translate("Akses cepat")}>
      {[{ label: 'Jadwal', to: 'jadwal', Icon: CalendarDays }, { label: 'Cuti', to: 'cuti', Icon: ClipboardCheck }, { label: 'Slip gaji', to: 'slip-gaji', Icon: Wallet }, { label: 'Laporan harian', to: 'laporan', Icon: FileText }, { label: 'KPI saya', to: 'kpi', Icon: Target }].map(({ label, to, Icon }) =>
        <Link key={to} className="panel" to={`/app/${to}`}><span className="icon-tile blue"><Icon size={20} /></span>{label}</Link>)}
    </div>
    <section className="panel section"><div className="section-head"><h2>{translate("Saldo cuti")}</h2><ArrowLink to="/app/cuti">{translate("Lihat cuti")}</ArrowLink></div>
      <Data query={balances}>{({ data }) => data.length ? <p className="balance"><strong>{data[0].remaining}</strong> {translate("hari tersisa")}</p> : <Empty title={translate("Saldo belum tersedia")} />}</Data>
    </section>
    {employeeId && <section className="panel section"><div className="section-head"><h2>{translate("Slip terakhir")}</h2><ArrowLink to="/app/slip-gaji">{translate("Buka slip")}</ArrowLink></div>
      <Data query={slips}>{({ data }) => {
        const latest = [...data].sort((a, b) => b.period.localeCompare(a.period))[0]
        return latest ? <dl className="summary"><div><dt>{periodLabel(latest.period)}</dt><dd>{rupiah(latest.net)}</dd></div></dl> : <Empty title={translate("Belum ada slip gaji")} />
      }}</Data>
    </section>}
    <section className="panel section"><div className="section-head"><h2>{translate("Pengumuman")}</h2></div>
      <Data query={notices}>{({ data }) => data.length ? <div className="stack">{data.slice(0, 2).map((item) => <div key={item.id}><strong>{item.title}</strong><p>{item.body}</p></div>)}</div> : <Empty title={translate("Tidak ada pengumuman")} />}</Data>
    </section>
  </>
}
