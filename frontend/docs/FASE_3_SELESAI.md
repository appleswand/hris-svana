# Fase 3 · Pembeda HRIS Svana

Implementasi frontend dimulai dari `main` pada commit `ece77dd`. Branch `fase-3-pembeda` mencakup tujuh kelompok layar dan kontrak draf di `src/types/draft/phase3.ts`. Semua data demo fiktif.

Rencana implementasi dimulai dengan kontrak draf dan lapisan API, dilanjutkan dengan tujuh kelompok layar, lalu pengujian alur admin dan karyawan.

## Cakupan

| Layar | Alur yang dapat dicoba |
| --- | --- |
| Tanya Vana | Buka panel dari top bar admin atau Ctrl/Cmd + K, atau pilih tab Vana di aplikasi karyawan. Jawaban Markdown muncul bertahap dengan sumber. Untuk contoh pengingat kontrak, pengguna meninjau ringkasan lalu menyetujui tindakan. |
| Radar kepatuhan | Lihat jumlah temuan per keparahan, kategori, tenggat, jumlah terdampak, dan tautan ke layar perbaikan. |
| Kinerja | Kelola siklus lima tahap, periksa pohon OKR, lakukan check-in, isi penilaian 360 dan catatan 1-on-1. Panel bukti memuat label Saran AI dan sumber. Pindahkan kartu kalibrasi pada grid 9-box dengan seret atau tombol. |
| Belajar | Pilih kursus berikut alasan rekomendasi, buka video, simulasi SCORM di iframe, dokumen, atau kuis. Kursus demo yang selesai menghasilkan sertifikat. |
| Ruang bersama | Terbitkan pengumuman, buat survei pulse, kirim respons, tinjau grafik eNPS dan tingkat respons, serta berikan apresiasi dengan tag B.E.R.K.A.H. Aduan anonim memakai kode pelacakan untuk melihat tanggapan HR. |
| Dompet | Saat wallet_enabled aktif, lihat EWA dan saldo koperasi, minta penawaran biaya lalu konfirmasi. Donasi sukarela mencakup jenis, mitra, frekuensi, nominal dan bukti setor. |
| Program nirlaba | Saat nonprofit_mode aktif, Admin HR mengelola relawan dan honor per kegiatan, serta membaca ringkasan donatur per periode. |

Komponen bersama Fase 1–2 yang digunakan mencakup judul halaman, kartu statistik, status, tabel, field, form, konfirmasi, loading, kosong, error, dan retry. Tambahan `react-markdown` merender konten Markdown Vana tanpa mengeksekusi HTML mentah. Kedua feature flag bernilai false secara bawaan.

## Menjalankan

```sh
cd frontend
npm install
npm run dev
```

Untuk demo fitur opsional, atur `VITE_WALLET_ENABLED=true` dan `VITE_NONPROFIT_MODE=true` di lingkungan Vite, kemudian mulai ulang server. Untuk mode API, gunakan `VITE_USE_MOCK=false` dan `VITE_API_URL`. Konfigurasi organisasi berasal dari `GET /api/v1/features`.

## Verifikasi

- Lint dan build produksi lulus. Seluruh 76 tes Vitest lulus. Tes mencakup pemisahan sesi, persetujuan eksplisit, parser SSE dengan frame terfragmentasi, kalibrasi lintas siklus, penilaian kuis, kode aduan, serta penggunaan satu kali penawaran EWA.
- Chromium menguji panel admin, tab karyawan 360 px, peninjauan dan persetujuan aksi Vana, pemindahan kartu 9-box, sertifikat kuis, aduan anonim, dua konfigurasi flag, pratinjau biaya dan pengajuan EWA, serta laporan donatur.
- Manifest dan muat ulang PWA offline diverifikasi. Lighthouse pada beranda aplikasi memberi skor 100 untuk aksesibilitas dan praktik terbaik. Vite masih melaporkan bundel utama di atas 500 kB sebelum kompresi.

## Batas integrasi

Respons AI, hasil survei, biaya EWA, saldo dan laporan donatur pada demo berasal dari fixture. Layanan produksi memerlukan backend SSE, kebijakan anonimitas beserta konfigurasi log, penyedia materi SCORM, dan integrasi transaksi organisasi. Kode B.E.R.K.A.H. ditampilkan sebagai enam huruf sesuai draf.

Rincian endpoint, model tambahan, dan keputusan integrasi tersedia pada bagian Fase 3 di [CONTRACT_REQUESTS.md](CONTRACT_REQUESTS.md).

## Tangkapan layar

[Tanya Vana](img/fase-3-vana.png) · [Kalibrasi](img/fase-3-kinerja.png) · [Pratinjau biaya EWA](img/fase-3-dompet.png)

## Catatan kontrak

# Permintaan kontrak API Fase 1

Tipe v0.1 dipertahankan. Usulan berikut ditandai dengan komentar `TODO kontrak` pada implementasi yang sudah memiliki jalur sementara. Sepakati payload dan otorisasi sebelum memakai mode API untuk fitur terkait.

| Kebutuhan | Kontrak yang diusulkan |
| --- | --- |
| Tren 30 hari | `GET /dashboard/attendance-trend` mengembalikan array `{ date, present }` berisi angka harian dari backend. |
| Jadwal | Konfirmasi payload PUT berupa `{ entries: ScheduleEntry[] }`, cakupan akses karyawan pada GET, dan endpoint perubahan atribut sif. |
| Absensi offline | Konfirmasi dukungan header `Idempotency-Key`, waktu pengambilan absensi offline, batas masa antrean, dan format respons penolakan geofence/wajah. |
| Koreksi absensi | GET absensi perlu menyertakan ID koreksi untuk endpoint persetujuan. Mode demo menggunakan ID catatan absensi sebagai pengganti. |
| Foto selfie absensi | Tambahkan akses gambar bertanda tangan, pendek masa berlakunya, khusus role yang diizinkan. |
| Persetujuan cuti | Konfirmasi payload `{ note }` untuk persetujuan dan penolakan. UI massal melakukan beberapa panggilan endpoint per pengajuan dan mempertahankan item yang gagal. |
| Form cuti | Konfirmasi multipart dengan `leave_type_id`, `start_date`, `end_date`, `reason`, dan `attachment`. |
| Impor Excel | Sepakati templat dan format kesalahan per baris. Demo memvalidasi kolom snake_case dan relasi unit, jabatan, serta lokasi pada berkas XLSX. |
| Profil perusahaan | `PATCH /company` memperbarui `name` dan `payroll_cutoff_day`. |
| Kalender libur | `GET /holidays?year=...` mengembalikan daftar `{ date, name, kind }` bersama metadata. |
| Atribut komponen gaji | `PATCH /pay-components/:id` menerima `{ taxable, recurring }`. |
| Laporan | Konfirmasi respons daftar `{ name, amount }` serta kebutuhan unduhan resmi selain CSV yang diekspor dari tabel. |
| Foto profil | `POST /employees/:id/photo` menerima gambar multipart dan mengembalikan `Employee` dengan `photo_url` terbaru. Demo menyimpan foto dalam sesi aktif. |
| Dokumen karyawan | Daftar dokumen dan tautan unduh yang dibatasi hak akses. |
| Data identitas | Endpoint yang dibatasi untuk mengungkap NIK/NPWP/rekening, jika dibutuhkan. Kontrak saat ini hanya menyediakan nilai tersamar. |

## Fase 2 · kontrak draf

Semua tipe Fase 2 berada di `src/types/draft/`. Prefix usulan untuk operasi di bawah adalah `/api/v1/draft`. Nama entitas dan field utama mengikuti draf pengguna. Backend menetapkan hak akses, langkah persetujuan aktif, batas lembur, hasil OCR, nilai buku, cicilan, hasil pesangon, serta artefak pajak dan tanda tangan.

| Modul | Permintaan kontrak |
| --- | --- |
| Pembacaan daftar | GET `/:koleksi?scope=admin,me,team,public&page=N` dengan tepat satu nilai scope per permintaan. Gunakan envelope daftar v0.1. Scope publik hanya menampilkan lowongan terbit. Identitas pengguna dan cakupan tim ditentukan dari token. |
| Perubahan entitas | POST `/:koleksi` dan PATCH `/:koleksi/:id` menerima JSON dan mengembalikan entitas. Penamaan koleksi yang dipakai ada di tabel berikutnya. Validasi per-field memakai envelope error Fase 1. |
| Alur | `steps[].condition` untuk editor awal memakai `field=nominal`, operator `>`, dan nilai rupiah. Minta backend menetapkan prioritas jika ada beberapa alur aktif untuk satu jenis. Demo menyimpan urutan tahap ketika pengajuan dibuat. |
| Kotak masuk | `tasks/decide` menerima POST JSON berisi `ids` dan `status`. Seluruh pilihan divalidasi sebelum perubahan. Status yang digunakan adalah menunggu, disetujui, dan ditolak. Cuti pada demo terhubung dengan data Fase 1. |
| Lembur | POST `/overtime` menerima multipart tanggal, waktu, alasan, dan persetujuan karyawan. GET `/overtime/weekly?from=&employee_id=&scope=` mengembalikan daftar `WeeklyOvertime { employee_id, week_start, hours }`. Peringatan dan jumlah jam berasal dari API. |
| Rekrutmen | GET jobs publik, POST `/jobs/:id/apply` dengan nama, email, WhatsApp dan CV PDF. PATCH applications untuk perpindahan tahap dan override HR. POST interviews memakai waktu ISO berzona Jakarta. Catatan kandidat mengusulkan model tambahan `Note { id, parent_id, text, date }`. |
| Penawaran | POST `/offers` menerima `application_id, template_id, salary, start_date`. POST `/offers/:id/send` mengirim surat ke penyedia tanda tangan kandidat setelah persetujuan. URL dokumen dan status dikembalikan backend. |
| Checklist | Template checklist menggunakan `Template { id, title, body }`. POST onboarding menetapkan tugas. POST `/onboarding/:id/document` menerima multipart `document`. Metadata contoh berkas memakai model Note. |
| Keuangan | POST `/claims/ocr` menerima multipart `receipt` dan mengembalikan merchant, date, amount. POST claims menerima foto dan hasil konfirmasi. POST loans menerima pokok dan alasan. Jadwal cicilan berasal dari Loan. |
| Aset | PATCH assets mengubah pemegang. Null berarti dikembalikan. Riwayat perawatan memakai model Note dengan ID aset di parent_id. QR mengodekan kode inventaris. |
| Offboarding | POST resignations menerima hari terakhir dan alasan. Status tambahan `selesai` menandai finalisasi. Checklist mengacu pada employee_id. Catatan exit interview memakai Note. GET `/severance/:employee_id` menyediakan seluruh hasil dan dasar hukum. POST `/resignations/:id/finish` harus memeriksa aset dan status persetujuan secara atomik. |
| Pajak | GET taxes menyediakan tautan unduhan yang diotorisasi per periode. Dua CSV lokal merupakan contoh data sintetis untuk demo. Format impor produksi ditentukan backend. |
| Dokumen | POST signatures menerima `template_id, employee_id`. POST `/signatures/:id/sign` menggunakan identitas sesi. Backend menyediakan integrasi penyedia, identifikasi penanda tangan, bukti, dan URL hasil. |
| Tim | GET `/team?date=` mengembalikan dua daftar bernama attendance dan leave. Setiap baris memuat nama tampilan, ID, serta waktu dan status absensi atau tanggal awal dan akhir cuti. |

| Koleksi API | Tipe respons |
| --- | --- |
| flows, tasks, overtime | ApprovalFlow, ApprovalTask, OvertimeRequest |
| jobs, candidates, applications, interviews, offers | JobPosting, Candidate, Application, Interview, Offer |
| onboarding, offboarding, resignations | OnboardingTask, OffboardingTask, Resignation |
| claims, loans, assets | ReimbursementClaim, Loan, Asset |
| taxes, signatures | TaxExport, SignatureRequest |
| templates, checklists | Template |
| notes, maintenance, exits, uploads | Note |

Nomor penerima WhatsApp rekrutmen dikonfigurasi melalui `VITE_RECRUITMENT_WA`. Tanpa nomor, WhatsApp membuka pilihan penerima. Untuk produksi, putuskan apakah nomor atau tautan terverifikasi harus dikirim per lowongan oleh backend.

## Fase 3 · kontrak draf pembeda

Tipe baru berada di `src/types/draft/phase3.ts`. Semua endpoint berikut relatif terhadap `/api/v1`. Identitas, hak akses, isolasi per perusahaan, status aksi dan hasil perhitungan ditentukan oleh backend. Mode mock menggunakan fixture fiktif selama sesi halaman.

| Modul | Kontrak integrasi yang diusulkan |
| --- | --- |
| Tanya Vana | GET `/assistant/history` mengembalikan riwayat percakapan sesi. POST `/assistant/messages` menerima JSON `{content}` dan mengirim `text/event-stream`. Frame `delta` berisi `{text}`, frame `done` berisi AssistantMessage lengkap dengan sumber dan usulan, dan frame `error` menutup jawaban sebagai gagal. |
| Persetujuan AI | POST `/assistant/actions/:id/approve` dipanggil hanya setelah pengguna meninjau dan menyetujui ringkasan. Gunakan Idempotency-Key berisi ID usulan, periksa pemilik, izin, dan masa berlaku usulan. Demo membuat pengingat pribadi saat disetujui. |
| Radar | GET `/compliance/items` memakai envelope daftar v0.1. Kategori, keparahan, jumlah terdampak, tenggat, dan tautan perbaikan berasal dari backend. Data demo bukan penetapan kewajiban hukum. |
| Kinerja | GET `/performance/workspace?cycle_id=` adalah proyeksi gabungan siklus, OKR, penilaian, catatan, bukti AI dan kalibrasi terpilih. POST/PATCH `/performance/cycles[/:id]`, POST `/objectives/:id/key-results/:kr/check-ins` dengan current, POST `/reviews`, POST `/one-on-ones`, dan PATCH `/review-cycles/:id/calibration/:employee_id`. OneOnOne menambahkan id, employee_id, cycle_id, note dan date. |
| Belajar | GET `/learning/catalog` menggabungkan Course, Enrollment milik pengguna dan rekomendasi dengan alasan. GET `/courses/:id/material` menambahkan url, question, options. POST `/enrollments` menerima course_id. POST `/enrollments/:id/complete` menerima jawaban kuis bila ada dan mengembalikan Enrollment termasuk certificate_url. Demo iframe menyediakan simulasi lokal. URL peluncuran SCORM/LMS serta pelacakan kemajuan produksi disediakan backend. |
| Engagement | GET `/engagement` mengembalikan pengumuman, survei dan apresiasi. Announcement memiliki id, title, body dan created_at. POST `/announcements`, POST `/surveys`, POST `/surveys/:id/responses` dengan answers skala 0–10, GET `/surveys/:id/results`, serta POST `/kudos`. SurveyResult.by_question berisi question dan average. eNPS dan tingkat respons langsung dari API. Tag memakai huruf B, E, R, K, A, H sampai organisasi menyediakan nama lengkap nilai. |
| Aduan anonim | POST `/grievances` mengirim category dan message, mengembalikan ID acak sebagai kode pelacakan. POST `/grievances/lookup` menerima kode. Kedua panggilan menghilangkan Authorization, cookie dan referrer, seperti pengiriman survei anonim. GET `/grievances` dan POST `/grievances/:id/reply` khusus HR terautentikasi. Backend perlu mengonfigurasi log, retensi, dan perlindungan kode pelacakan agar identitas pelapor tidak disimpan. |
| Feature flag | GET `/features` mengembalikan wallet_enabled dan nonprofit_mode untuk organisasi sesi. Kedua flag demo bernilai false secara bawaan. Backend tetap memeriksa flag dan role untuk setiap operasi. |
| Dompet | GET `/wallet` mengembalikan Wallet, requests, donations dan daftar nama partners. POST `/wallet/ewa/quotes` menerima amount, mengembalikan EwaQuote dengan id, amount, fee, expires_at. POST `/wallet/ewa/requests` menerima quote_id yang terikat pengguna dan Idempotency-Key. POST `/wallet/donations` menerima kind, partner_name, amount dan recurring serta mengembalikan receipt_url. Masa berlaku, biaya, batas dan nominal akhir diverifikasi oleh backend. |
| Nirlaba | GET `/nonprofit/workspace` berisi volunteers, payments dan reports. POST/PATCH `/volunteers[/:id]`, POST `/activity-pay`. DonorReport memuat period, program, volunteers, activities dan honor_total. Laporan demo adalah snapshot contoh. |

Angka, bukti, jawaban Vana, materi dan sertifikat demo disediakan untuk pengujian UI. Integrasi produksi memerlukan implementasi dan kesepakatan kontrak backend di atas.
