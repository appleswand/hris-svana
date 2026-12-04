# Kontrak API Fase 1: keputusan backend

Dokumen ini menjawab `frontend/docs/CONTRACT_REQUESTS.md` dan mencatat endpoint tambahan. Tipe v0.1 di `frontend/AGENTS.md` tetap berlaku. Field tambahan di respons boleh diabaikan tampilan.

## Jawaban atas permintaan kontrak

| Kebutuhan | Keputusan backend |
| --- | --- |
| Tren 30 hari | `GET /dashboard/attendance-trend` → array `{ date, present }` 30 hari, hari ini paling akhir. Bukan format daftar `{ data, meta }`. |
| Jadwal | `PUT /schedules` menerima `{ entries: ScheduleEntry[] }` (maks. 2000) dan menjawab `{ data: entries }`. Boleh dipakai `manajer` (timnya), `admin_hr`, `owner`. `GET /schedules`: karyawan melihat jadwalnya sendiri, manajer timnya. Ubah sif: `PATCH /shifts/:id` dengan `name`, `start_time`, `end_time`, `break_minutes`. |
| Absensi offline | Header `Idempotency-Key` didukung pada `check-in` dan `check-out`: kunci yang sama mendapat jawaban yang sama. **Mohon kirim `captured_at`** (ISO 8601, waktu foto diambil) dalam form `check-in` dan body JSON `check-out`. Tanpa itu, jam absen offline tercatat saat sinyal kembali. Batas antrean 72 jam. Penolakan: `422 di_luar_radius` (dengan jarak di `message`), `409 sudah_absen`, `409 belum_absen_masuk`, `422 waktu_tidak_valid`. Wajah belum dicek: `face_match` selalu `belum`. Catatan: `flushPunches` berhenti di item pertama yang gagal; item yang ditolak `422`/`409` sebaiknya dihapus dari antrean dan ditampilkan ke karyawan, agar tidak macet selamanya. |
| Koreksi absensi | `AttendanceRecord` kini membawa `correction_id` (tambahan). `POST /attendance/corrections/:id/approve` dan `/reject` menerima ID koreksi **atau** ID catatan absensi, jadi kode yang ada tetap jalan. `POST /attendance/:id/corrections` menerima `{ reason, check_in_at?, check_out_at? }`; jam usulan diterapkan saat disetujui. Yang boleh memutuskan: atasan langsung, `admin_hr`, `owner`; tidak boleh menyetujui milik sendiri. |
| Foto selfie | `GET /attendance/:id/selfie` → `{ url, expires_in }`. URL bertanda tangan berlaku 10 menit, bisa langsung dipakai di `<img src>`. Bisa diakses karyawan itu sendiri, atasannya, dan admin. |
| Persetujuan cuti | Body `{ note }` opsional pada `approve`, `reject`, `cancel`. Pembatalan hanya oleh pemohon atau admin, dan cuti yang sudah dimulai tidak bisa dibatalkan. |
| Form cuti | Multipart `leave_type_id`, `start_date`, `end_date`, `reason`, `attachment` (opsional, maks. 5 MB). `days` dihitung backend: hari kerja menurut jadwal, atau Senin–Jumat tanpa hari libur. Error: `409 bentrok`, `422 saldo_kurang`, `422 bukan_hari_kerja`. `LeaveBalance` membawa tambahan `pending` (hari yang masih menunggu). |
| Impor Excel | Kolom sama dengan `importColumns`. Kolom opsional: `nik`, `npwp`, `bank_name`, `bank_account`, `manager_id`. Tanggal boleh `YYYY-MM-DD` atau sel tanggal Excel. Semua baris harus valid. Jika ada yang salah: `422 impor_tidak_valid`, `fields` berisi `{ "baris 3": ["gender: Isi L atau P."] }`, dan tidak ada yang disimpan. Berhasil: `{ imported: n }`. |
| Profil perusahaan | `PATCH /company` menerima `name`, `payroll_cutoff_day`, juga `umk`, `jkk_rate` (0,0024–0,0174), `late_grace_minutes`, `npwp`. Menjawab `Company` plus field tambahan tersebut. |
| Kalender libur | `GET /holidays?year=2026` → daftar `{ date, name, kind }`. Libur nasional & cuti bersama 2026 (SKB 3 Menteri) sudah terisi. Admin menambah lewat `PUT /holidays { holidays: [...] }`. |
| Atribut komponen gaji | `PATCH /pay-components/:id` menerima `taxable`, `recurring`, `bpjs_base`, `name`. Komponen mesin (`system: true`: BPJS, PPh 21) ditolak `409 komponen_sistem`; sebaiknya tombolnya dinonaktifkan. |
| Laporan | `GET /reports/pph21` → satu baris per karyawan (`"Nama (No)"`) + baris terakhir `Total PPh 21`. `GET /reports/bpjs` → baris per program (JHT, JKK, JKM, JP, Kesehatan; perusahaan & karyawan) + `Total iuran`. Unduhan resmi Coretax masuk Fase 2. |
| Foto profil | `POST /employees/:id/photo` multipart `photo` (gambar, maks. 5 MB) → `Employee`. `photo_url` adalah URL bertanda tangan yang berlaku 24 jam. Karyawan bisa mengganti fotonya sendiri. |
| Dokumen karyawan | Belum di Fase 1. |
| Data identitas | NIK, NPWP, dan rekening disimpan terenkripsi dan hanya dikirim tersamar. Belum ada endpoint untuk membuka nilai aslinya. Rekening asli hanya keluar di berkas transfer bank (admin). |

## Endpoint tambahan yang perlu layar

| Endpoint | Untuk apa | Usulan layar |
| --- | --- | --- |
| `GET/PUT /employees/:id/pay-items` (`{ items: [{ component_id, amount }] }`) | Gaji pokok, tunjangan, potongan tetap per karyawan. **Tanpa ini payroll menghasilkan Rp0.** | Tab "Gaji & Bank" di detail karyawan |
| `POST /employees`, `PATCH /employees/:id` menerima `nik`, `npwp`, `bank_name`, `bank_account`, `manager_id` | Data yang dibutuhkan payroll, transfer bank, dan alur persetujuan | Tambah ke wizard karyawan |
| `GET /users`, `POST /users` (`{ role, employee_id?, full_name? }` → `{ user_id, token }`), `POST /users/:id/tokens` | Membuat akun dan memberi token akses | Halaman "Akun pengguna" untuk admin; token tampil sekali dengan tombol salin |
| `POST /contracts` (`{ employee_id, type, start_date, end_date?, extension_no? }`) | Mencatat kontrak PKWT/PKWTT. `extension_no` otomatis bila kosong. | Tombol "Tambah kontrak" di tab Kontrak |
| `POST /org-units`, `POST /positions`, `POST /pay-components` | Menambah data master | Tombol tambah di halaman terkait |

## Aturan umum

- Login: `Authorization: Bearer <token>`. Token tidak valid → `401 tidak_berwenang`; tampilan sebaiknya kembali ke halaman login.
- Peran tanpa akses → `403 dilarang`. Data di luar cakupan peran → `404` (tidak membocorkan keberadaan data).
- Daftar tanpa `?page` mengembalikan semua baris (maks. 2000), dengan `meta.per_page` = jumlah baris. Dengan `?page=n&per_page=m` (maks. 100) hasilnya dipotong per halaman.
- Semua kode error berupa kata Indonesia berhuruf kecil, misalnya `validasi`, `di_luar_radius`, `ada_anomali_kritis`. Pesan di `message` siap ditampilkan.
- `PayrollRun`: hitung ulang (`calculate`) boleh berkali-kali selama belum `dikunci`. `lock` ditolak `409 ada_anomali_kritis` selama ada anomali kritis yang belum ditandai selesai. Slip baru terlihat oleh karyawan setelah periode dikunci.
- `Payslip.pdf_url` selalu `null` di Fase 1. Tampilan bisa mencetak slip dari data JSON.
- `PayslipLine.explanation` selalu berisi asal angka, termasuk rumus TER, batas upah BPJS, dan prorata karyawan baru.
