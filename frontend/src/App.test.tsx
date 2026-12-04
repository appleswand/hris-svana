import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { App } from './App'
import type { Role } from './types'

vi.mock('./components/AttendanceChart', () => ({ default: () => <h2>Tren kehadiran</h2> }))
vi.mock('leaflet', () => ({
  map: () => ({ setView: () => ({ remove: () => undefined }) }),
  tileLayer: () => ({ addTo: () => ({ on: () => undefined }) }),
  circle: () => ({ addTo: () => undefined }),
}))

beforeEach(() => localStorage.clear())

function visit(path: string, role?: Role) {
  window.history.replaceState({}, '', path)
  if (role) localStorage.setItem('hris_token', `demo:${role}`)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><App /></QueryClientProvider>)
}

it('mengarahkan karyawan ke aplikasi dengan tab Vana', async () => {
  visit('/')
  fireEvent.change(screen.getByLabelText('Peran'), { target: { value: 'karyawan' } })
  fireEvent.click(screen.getByRole('button', { name: 'Masuk' }))
  expect(await screen.findByRole('heading', { name: 'Halo, Nadia' })).toBeVisible()
  expect(screen.getByRole('navigation', { name: 'Menu karyawan' }).querySelectorAll('a')).toHaveLength(6)
})

it.each([
  ['/admin', 'Ringkasan HR'],
  ['/admin/karyawan', 'Karyawan'],
  ['/admin/karyawan/baru', 'Tambah karyawan'],
  ['/admin/karyawan/00000000-0000-4000-8000-000000000101', 'Nadia Prameswari'],
  ['/admin/struktur', 'Struktur organisasi'],
  ['/admin/kontrak', 'Kontrak kerja'],
  ['/admin/lokasi', 'Lokasi kerja'],
  ['/admin/jadwal', 'Jadwal dan sif'],
  ['/admin/kehadiran', 'Kehadiran'],
  ['/admin/cuti', 'Pengajuan cuti'],
  ['/admin/penggajian', 'Penggajian'],
  ['/admin/komponen-gaji', 'Komponen gaji'],
  ['/admin/laporan', 'Laporan'],
  ['/admin/pengaturan', 'Pengaturan perusahaan'],
])('merender layar admin %s', async (path, title) => {
  visit(path, 'admin_hr')
  expect(await screen.findByRole('heading', { name: title, level: 1 })).toBeVisible()
})

it.each([
  ['/app', 'Halo, Nadia'], ['/app/jadwal', 'Jadwal Anda'], ['/app/kehadiran', 'Kehadiran'],
  ['/app/cuti', 'Cuti Anda'], ['/app/slip-gaji', 'Slip gaji'], ['/app/profil', 'Profil Anda'],
])('merender layar karyawan %s', async (path, title) => {
  visit(path, 'karyawan')
  expect(await screen.findByRole('heading', { name: title, level: 1 })).toBeVisible()
})

it('membatasi penggajian untuk manajer', async () => {
  visit('/admin/penggajian', 'manajer')
  expect(await screen.findByRole('heading', { name: 'Ringkasan HR' })).toBeVisible()
  expect(screen.queryByRole('link', { name: 'Penggajian' })).not.toBeInTheDocument()
})

it.each([
  ['/admin/alur','Alur persetujuan'], ['/admin/persetujuan','Kotak masuk persetujuan'], ['/admin/lembur','Rekap lembur'],
  ['/admin/rekrutmen','Rekrutmen'], ['/admin/onboarding','Onboarding karyawan'], ['/admin/klaim','Reimbursement dan kasbon'],
  ['/admin/aset','Inventaris aset'], ['/admin/offboarding','Offboarding'], ['/admin/pajak','Ekspor Coretax'], ['/admin/dokumen','Dokumen dan tanda tangan'],
])('merender layanan HR %s', async (path,title) => {
  visit(path,'admin_hr')
  expect(await screen.findByRole('heading',{name:title,level:1})).toBeVisible()
})

it.each([
  ['/app/layanan','Pengajuan karyawan'], ['/app/onboarding','Onboarding Anda'], ['/app/offboarding','Offboarding Anda'], ['/app/dokumen','Tanda tangan Anda'],
])('merender layanan mandiri %s', async (path,title) => {
  visit(path,'karyawan')
  expect(await screen.findByRole('heading',{name:title,level:1})).toBeVisible()
})

it('membuka karier tanpa sesi', async () => {
  visit('/karier')
  expect(await screen.findByRole('link',{name:'Lihat lowongan'})).toBeVisible()
})
it('membuka tim dari aplikasi manajer',async () => {
  visit('/app/tim','manajer')
  expect(await screen.findByRole('heading',{name:'Tim Anda'})).toBeVisible()
  expect(screen.getByRole('navigation',{name:'Menu karyawan'}).querySelectorAll('a')).toHaveLength(7)
})

it.each([
 ['/admin/radar','Radar kepatuhan'],['/admin/kinerja','Kinerja'],['/admin/belajar','Belajar'],['/admin/engagement','Ruang bersama'],
])('membuka layar pembeda %s',async(path,title)=>{
 visit(path,'admin_hr');expect(await screen.findByRole('heading',{name:title,level:1})).toBeVisible()
})
it('menampilkan pertanyaan awal Vana pada aplikasi karyawan',async()=>{
 visit('/app/vana','karyawan');expect(await screen.findByRole('button',{name:'Sisa cuti saya berapa?'})).toBeVisible()
})
it.each([
 ['/app/dompet','karyawan','VITE_WALLET_ENABLED','Dompet Anda'],
 ['/admin/nirlaba','admin_hr','VITE_NONPROFIT_MODE','Program nirlaba']
] as const)('menerapkan flag pada tautan langsung %s',async(path,role,flag,title)=>{
 vi.stubEnv(flag,'true')
 try{visit(path,role);expect(await screen.findByRole('heading',{name:title,level:1})).toBeVisible()}finally{vi.unstubAllEnvs()}
})

it.each([
 ['konsolidasi','Dashboard konsolidasi'],['analitik','Analitik tenaga kerja'],
 ['integrasi','Marketplace integrasi'],['peran','Peran dan izin'],['audit','Log audit'],
 ['privasi','Pusat privasi'],['sso','Pengaturan SSO'],['branding','Identitas merek'],['pengembang','Pengembang']
])('membuka area enterprise %s',async(path,title)=>{
 visit('/admin/'+path,'admin_hr')
 expect(await screen.findByRole('heading',{name:title,level:1})).toBeVisible()
})
it('menyediakan privasi pribadi dalam bahasa Inggris',async()=>{
 localStorage.setItem('svana_language','en')
 visit('/app/privasi','karyawan')
 expect(await screen.findByRole('heading',{name:'Privacy center',level:1})).toBeVisible()
})
it('membatasi pengaturan pengembang dari menu pemilik dan rute langsung',async()=>{
 visit('/admin/pengembang','owner')
 expect(await screen.findByRole('heading',{name:'Ringkasan HR',level:1})).toBeVisible()
 expect(screen.queryByRole('link',{name:'Pengembang'})).not.toBeInTheDocument()
})

it('membuka halaman akun pengguna dan akun saya',async()=>{
 visit('/admin/pengguna','owner')
 expect(await screen.findByRole('heading',{name:'Akun pengguna',level:1})).toBeVisible()
 expect(await screen.findByText('pemilik@contoh.id')).toBeVisible()
})
it('menampilkan ganti kata sandi di profil karyawan',async()=>{
 visit('/app/profil','karyawan')
 expect(await screen.findByRole('heading',{name:'Akun dan kata sandi'})).toBeVisible()
})

it('membuka laporan harian, KPI saya, dan validasi laporan',async()=>{
 visit('/app/laporan','karyawan')
 expect(await screen.findByRole('heading',{name:'Laporan harian',level:1})).toBeVisible()
 expect(await screen.findByRole('button',{name:'Kirim laporan'})).toBeVisible()
})
it('menampilkan KPI saya',async()=>{
 visit('/app/kpi','karyawan')
 expect(await screen.findByRole('heading',{name:'KPI saya',level:1})).toBeVisible()
})
it('membuka validasi laporan harian untuk admin',async()=>{
 visit('/admin/laporan-harian','admin_hr')
 expect(await screen.findByRole('heading',{name:'Laporan harian',level:1})).toBeVisible()
})
it('menampilkan layar kiosk yang belum disiapkan',async()=>{
 visit('/kiosk')
 expect(await screen.findByRole('heading',{name:'Kiosk belum disiapkan'})).toBeVisible()
})
it.each([['analitik-pemilik','Analitik Pemilik'],['proyek','Proyek dan program'],['lisensi','Lisensi profesi'],['upah-variabel','Upah variabel']])('membuka modul %s',async(path,title)=>{
 visit('/admin/'+path,'owner')
 expect(await screen.findByRole('heading',{name:title,level:1})).toBeVisible()
})
