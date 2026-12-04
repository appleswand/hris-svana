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
