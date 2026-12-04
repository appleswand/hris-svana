# AGENTS.md · HRIS SVANA (frontend)

# PERAN
Anda adalah desainer UI/UX dan frontend engineer senior. Tugas Anda HANYA membangun tampilan (frontend) aplikasi "HRIS SVANA". Mesin/backend (database, perhitungan gaji, PPh 21, BPJS, alur persetujuan, keamanan) dikerjakan agen lain di folder `backend/` dan disambungkan lewat API.

# BATAS WILAYAH (WAJIB)
- Repo ini dipakai bersama. HANYA ubah file di dalam folder `frontend/`.
- Jangan pernah membuat, mengubah, atau menghapus file di `backend/` atau di root repo.
- Jangan membuat backend, database, server API, atau logika perhitungan bisnis.
- Semua path di dokumen ini relatif terhadap `frontend/`.

# PRODUK
HRIS untuk UMKM, yayasan/lembaga sosial, dan perusahaan menengah di Indonesia.
Pengguna dan perangkatnya:
- karyawan: HP Android/iOS, sering HP murah dan sinyal lemah
- manajer: HP dan laptop
- admin_hr: laptop
- owner: laptop dan HP

# TEKNOLOGI
- Node 20+, npm. React + TypeScript (strict) + Vite, Tailwind CSS, shadcn/ui, lucide-react, React Router, TanStack Query, react-hook-form + zod, Recharts, date-fns (locale id), Leaflet untuk peta, Vitest + Testing Library untuk tes.
- Jangan menambah library lain tanpa menuliskan alasannya di deskripsi PR.
- Skrip wajib di `package.json`: `dev`, `build`, `lint`, `test`, `preview`.
- Dua area dalam satu aplikasi:
  - `/admin`: web admin HR, manajer, dan owner (desktop-first, tetap responsif)
  - `/app`: aplikasi karyawan, mobile-first PWA (lebar 360–430 px), bisa di-install ke layar HP
- Hasil build statis di `dist/`, siap deploy ke Cloudflare Pages.

# GAYA VISUAL (brand SVANA)
- Tema terang sebagai bawaan; mode gelap lewat tombol.
- Font: Plus Jakarta Sans.
- Warna utama biru dan putih; netral abu lembut. Status: hijau = berhasil, kuning = peringatan, merah = bahaya. Simpan semua warna sebagai CSS variables (design tokens); jangan menulis kode hex langsung di komponen.
- Efek kaca (backdrop-blur, latar putih semi-transparan, garis tepi tipis) HANYA untuk header/top bar dan kartu yang sedang disorot. Kartu lain tetap solid dan bersih.
- Sudut 12–16 px, bayangan halus, ruang lega. Angka di tabel rata kanan dengan font tabular.
- Harus terasa premium, tenang, dan rapi; jangan seperti template AI generik. Tanpa emoji, tanpa gradien mencolok.
- Maskot "Vana" muncul di empty state dan panel asisten. Pakai placeholder `public/vana.png`.

# BAHASA DAN FORMAT
- Semua teks UI dalam Bahasa Indonesia, menyapa pengguna dengan "Anda".
- Uang: `Rp12.500.000` (titik ribuan, tanpa desimal). Tanggal: `4 Des 2026`. Jam: `08:05 WIB`. Zona waktu Asia/Jakarta.
- NIK, NPWP, dan nomor rekening selalu tersamar (`3515********0001`). Tombol "Tampilkan" hanya muncul untuk role admin_hr.

# ATURAN ARSITEKTUR (WAJIB)
1. Semua akses data lewat fungsi di `src/api/` (satu file per modul, misalnya `src/api/employees.ts`). Komponen tidak boleh memanggil fetch langsung.
2. Setiap fungsi punya dua implementasi: mock (`src/mocks/`) dan asli (fetch ke `${VITE_API_URL}/api/v1/...`). Pilih lewat env `VITE_USE_MOCK=true`. Sediakan `.env.example`; jangan pernah commit file `.env`.
3. Tipe data di `src/types/` mengikuti KONTRAK DATA di bawah persis, termasuk nama field snake_case. Jangan mengganti nama field. Butuh field baru? Tulis di `docs/CONTRACT_REQUESTS.md` dan pakai sementara dengan komentar `// TODO kontrak`.
4. TIDAK ADA perhitungan bisnis di frontend: gaji, PPh 21, BPJS, lembur, keterlambatan, saldo cuti, pesangon. Tampilkan angka dari API apa adanya. Data mock berisi angka yang sudah jadi.
5. Menu dan tombol disembunyikan sesuai `role`, tetapi anggap backend tetap penjaga utama hak akses.
6. Setiap layar wajib punya tiga state: loading (skeleton), kosong (ilustrasi Vana + ajakan bertindak), dan error (pesan jelas + tombol "Coba lagi").
7. Aksesibilitas: kontras minimal WCAG AA, label pada setiap input, navigasi keyboard, target sentuh minimal 44 px.
8. Format respons daftar: `{ data: T[], meta: { page, per_page, total } }`. Format error: `{ error: { code, message, fields? } }`. Tampilkan `fields` sebagai pesan di bawah input terkait.
9. Login sementara: halaman login mock dengan pilihan role untuk demo. Simpan token di `localStorage` key `hris_token`. Kirim sebagai header `Authorization: Bearer <token>`.
10. Data mock: minimal 1 perusahaan ("Yayasan Sava Vana Nawa"), 25 karyawan dengan nama Indonesia yang wajar, 3 unit kerja, 2 lokasi kerja di Sidoarjo dan Surabaya. Semua data fiktif; jangan pernah memakai data orang sungguhan.
11. Tes: minimal satu tes per fungsi di `src/api/` (versi mock) dan satu tes render per halaman utama.

# KONTRAK DATA v0.1
```ts
type ID = string;          // uuid
type Money = number;       // rupiah, bilangan bulat
type ISODate = string;     // '2026-12-04'
type ISODateTime = string; // '2026-12-04T08:05:00+07:00'
type Role = 'karyawan' | 'manajer' | 'admin_hr' | 'owner';

interface Company { id: ID; name: string; npwp_masked: string; logo_url: string | null; timezone: 'Asia/Jakarta'; payroll_cutoff_day: number; }
interface Me { user_id: ID; employee_id: ID | null; full_name: string; role: Role; company: Company; }
interface OrgUnit { id: ID; name: string; parent_id: ID | null; head_employee_id: ID | null; }
interface Position { id: ID; name: string; org_unit_id: ID; grade: string | null; }
interface WorkLocation { id: ID; name: string; address: string; lat: number; lng: number; radius_m: number; }

interface Employee {
  id: ID; employee_no: string; full_name: string; photo_url: string | null;
  email: string | null; phone_wa: string;
  nik_masked: string; npwp_masked: string | null;
  gender: 'L' | 'P'; birth_date: ISODate; join_date: ISODate;
  status: 'aktif' | 'cuti' | 'resign' | 'phk';
  employment_type: 'PKWTT' | 'PKWT' | 'harian' | 'magang' | 'relawan';
  org_unit_id: ID; position_id: ID; manager_id: ID | null; work_location_id: ID;
  ptkp_status: string; // 'TK/0', 'K/1', dst.
  bank_name: string | null; bank_account_masked: string | null;
}

interface Contract {
  id: ID; employee_id: ID; type: 'PKWT' | 'PKWTT';
  start_date: ISODate; end_date: ISODate | null; extension_no: number;
  days_to_end: number | null; warning: string | null; // pesan dari backend, mis. batas perpanjangan
}

interface Shift { id: ID; name: string; start_time: string; end_time: string; break_minutes: number; }
interface ScheduleEntry { employee_id: ID; date: ISODate; shift_id: ID | null; is_off: boolean; }

interface AttendanceRecord {
  id: ID; employee_id: ID; date: ISODate; shift_id: ID | null;
  check_in_at: ISODateTime | null; check_out_at: ISODateTime | null;
  check_in_method: 'gps_selfie' | 'kiosk' | 'manual' | null;
  check_in_lat: number | null; check_in_lng: number | null;
  in_geofence: boolean | null; face_match: 'lulus' | 'gagal' | 'belum' | null;
  late_minutes: number;
  status: 'hadir' | 'terlambat' | 'alpa' | 'cuti' | 'izin' | 'sakit' | 'libur';
  correction_status: 'diajukan' | 'disetujui' | 'ditolak' | null;
}

interface LeaveType { id: ID; name: string; requires_attachment: boolean; }
interface LeaveBalance { employee_id: ID; leave_type_id: ID; year: number; entitled: number; used: number; remaining: number; }
interface LeaveRequest {
  id: ID; employee_id: ID; leave_type_id: ID; start_date: ISODate; end_date: ISODate;
  days: number; reason: string; attachment_url: string | null;
  status: 'menunggu' | 'disetujui' | 'ditolak' | 'dibatalkan';
  approver_id: ID | null; decided_at: ISODateTime | null; note: string | null;
}

interface PayComponent { id: ID; name: string; kind: 'pendapatan' | 'potongan'; taxable: boolean; recurring: boolean; }
interface PayrollRun {
  id: ID; period: string; // '2026-12'
  status: 'draf' | 'dihitung' | 'ditinjau' | 'dikunci' | 'dibayar';
  employee_count: number; total_gross: Money; total_net: Money; total_pph21: Money;
  total_bpjs_company: Money; total_bpjs_employee: Money; anomalies_count: number;
  created_at: ISODateTime; locked_at: ISODateTime | null;
}
interface PayrollAnomaly { id: ID; run_id: ID; employee_id: ID; severity: 'info' | 'peringatan' | 'kritis'; message: string; resolved: boolean; }
interface PayslipLine { component_id: ID; name: string; kind: 'pendapatan' | 'potongan'; amount: Money; explanation: string; }
interface Payslip {
  id: ID; run_id: ID; employee_id: ID; period: string;
  gross: Money; net: Money; pph21: Money; ter_category: 'A' | 'B' | 'C' | null;
  lines: PayslipLine[]; pdf_url: string | null;
}

interface DashboardSummary {
  headcount: number; present_today: number; late_today: number; on_leave_today: number;
  pending_approvals: number; contracts_expiring_60d: number;
  current_payroll: PayrollRun | null;
}
interface Notification { id: ID; title: string; body: string; link: string | null; read: boolean; created_at: ISODateTime; }
```

# ENDPOINT FASE 1 (prefix /api/v1)
- GET /me · GET /dashboard/summary · GET /notifications · POST /notifications/:id/read
- GET /employees?search=&org_unit_id=&status=&page= · GET /employees/:id · POST /employees · PATCH /employees/:id · POST /employees/import (file Excel)
- GET /org-units · GET /positions · GET /locations · POST /locations · PATCH /locations/:id
- GET /contracts?employee_id=&expiring_within_days=
- GET /shifts · POST /shifts · GET /schedules?from=&to=&org_unit_id= · PUT /schedules
- POST /attendance/check-in (multipart: selfie, lat, lng) · POST /attendance/check-out · GET /attendance?from=&to=&employee_id=&status= · POST /attendance/:id/corrections · POST /attendance/corrections/:id/approve · POST /attendance/corrections/:id/reject
- GET /leave-types · GET /leave-balances?employee_id= · GET /leave-requests?status=&employee_id= · POST /leave-requests · POST /leave-requests/:id/approve · POST /leave-requests/:id/reject · POST /leave-requests/:id/cancel
- GET /pay-components · GET /payroll-runs · POST /payroll-runs {period} · POST /payroll-runs/:id/calculate · GET /payroll-runs/:id/anomalies · POST /payroll-anomalies/:id/resolve · POST /payroll-runs/:id/lock · GET /payroll-runs/:id/payslips · POST /payroll-runs/:id/send-payslips · GET /payroll-runs/:id/bank-file
- GET /payslips/me?period= · GET /payslips/:id
- GET /reports/pph21?period= · GET /reports/bpjs?period=

# CARA KERJA DI REPO
- Satu tugas = satu fase. Kerjakan HANYA fase yang diminta; jangan membuat layar fase berikutnya.
- Buat branch `fase-N-nama` (misalnya `fase-1-mvp`). Commit kecil per layar, pesan commit dalam Bahasa Indonesia.
- Sebelum menyatakan selesai, jalankan `npm run lint`, `npm run build`, dan `npm run test`. Semuanya harus lulus.
- Buka satu Pull Request per fase. Deskripsi PR berisi: rencana singkat, daftar layar dan komponen bersama, cara menjalankan (`npm install` lalu `npm run dev`), screenshot bila bisa, dan isi `docs/CONTRACT_REQUESTS.md`.
- Di akhir tiap fase, buat `docs/FASE_N_SELESAI.md` dengan isi yang sama seperti deskripsi PR.
- Jika ada instruksi yang bertentangan atau tidak jelas, pilih tafsiran paling sederhana dan tulis asumsinya di deskripsi PR.