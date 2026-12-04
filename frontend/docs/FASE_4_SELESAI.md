# Fase 4 · Enterprise

Branch `fase-4-enterprise` dimulai dari `main` pada commit `dcec27a`. Implementasi menambahkan kontrak draf dan adapter API, menghubungkan layar ke shell Fase 1–3, lalu menguji alur admin dan karyawan dengan data fiktif.

| Layar | Yang dapat dicoba |
| --- | --- |
| Konsolidasi | Pilih semua entitas atau satu entitas di top bar. Bandingkan headcount, payroll, turnover dan isu kritis. |
| Analitik | Pilih unit pada peta panas untuk memeriksa faktor risiko. Jalankan beberapa parameter simulasi biaya, simpan pratinjau, lalu bandingkan hasil per entitas dan unit. |
| Integrasi | Periksa status dan waktu sinkronisasi, buka pesan error, lalu sambungkan atau putuskan penyedia. |
| Peran dan izin | Ubah izin pada matriks, buat peran khusus dan pratinjau visibilitas serta hak ubah field pada profil contoh. |
| Log audit | Filter pelaku, aksi, jenis entitas dan rentang tanggal. Ekspor CSV lintas halaman mengikuti filter. |
| Privasi | Karyawan mengirim permintaan melalui Profil. Admin meninjau tenggat dan persetujuan, mengubah masa simpan dan mencatat insiden. |
| SSO | Pilih Google atau Microsoft dan tetapkan peran yang wajib memakai autentikasi dua langkah. |
| Branding | Pratinjau logo, token warna, domain dan nama pengirim. Setelah disimpan, logo dan warna tampil di shell. |
| Pengembang | Buat kunci berscope, lihat rahasia satu kali, lalu cabut kunci. Daftarkan webhook, pilih event, uji pengiriman dan lihat hasil terakhir. |
| Bahasa | Indonesia sebagai bawaan. Pilihan Inggris tersedia saat masuk dan di top bar. Pilihan disimpan pada perangkat. |

Komponen bersama yang dipakai mencakup PageHeader, DataTable, Table, StatusBadge, MoneyText, Field, ConfirmDialog, serta state memuat, kosong dan gagal. Karyawan dan manajer memiliki akses mandiri ke pusat privasi. Pemilik dapat membuka konsolidasi dan analitik. Konfigurasi enterprise lainnya tersedia untuk Admin HR.

## Menjalankan

Dari root repositori, jalankan perintah berikut. Mode mock aktif secara bawaan. Untuk menguji adapter produksi, atur `VITE_USE_MOCK=false` dan `VITE_API_URL` ke backend yang mendukung kontrak draf.

```sh
cd frontend
npm install
npm run dev
```

## Hasil verifikasi

- Lint, build produksi dan 93 tes Vitest lulus. Tes mencakup rute per peran, paginasi dan pemisahan entitas, izin, privasi, SSO, metadata kunci, webhook dan simulasi.
- Chromium memeriksa direktori 5.000 karyawan dengan 100 baris per halaman. Pengguliran mencapai baris ke-100, halaman berikutnya dapat dibuka, dan paling banyak 14 elemen baris berada di badan tabel saat pengujian.
- Pengujian browser juga mencakup konsolidasi, analitik, peran, audit, integrasi, SSO, branding, API key, webhook dan permintaan privasi dalam bahasa Inggris pada lebar 360 px. Beranda karyawan berhasil dimuat ulang saat offline.
- Lighthouse pada beranda karyawan memberi skor 100 untuk aksesibilitas dan 100 untuk praktik terbaik. Area halaman dimuat secara terpisah. Hasil build tidak memunculkan peringatan chunk besar.
- Pengujian memakai mock frontend. Integrasi penyedia, model prediksi dan simulasi produksi, kewajiban dua langkah, hak akses, pengiriman webhook dan penerapan kebijakan retensi memerlukan backend. Data uji disimpan dalam memori. Teks bebas dari API tetap ditampilkan sesuai bahasa sumber.

[Tangkapan layar konsolidasi](img/fase-4-konsolidasi.png) · [Privasi karyawan pada lebar 360 px](img/fase-4-privasi.png)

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

## Fase 4 · Enterprise

Kontrak frontend berada di `src/types/draft/enterprise.ts`. Semua endpoint berikut memakai prefiks `/api/v1`. Respons daftar memakai `data` dan `meta` dengan `page`, `per_page`, dan `total`. Backend menentukan entitas yang boleh diakses oleh pengguna dan memeriksa izin pada setiap operasi.

| Area | Usulan kontrak |
| --- | --- |
| Entitas | GET /entities dan GET /consolidated-summary?entity_id=all atau ID entitas. Totals berisi metrik yang sama dengan setiap baris. Turnover berupa persen. |
| Analitik | GET /analytics/attrition dan GET /simulations menerima entity_id. POST /simulations/preview menerima name dan inputs; POST /simulations menyimpan preview_id. Rincian biaya per entitas dan unit berisi name, before, after. Seluruh hasil dan bobot faktor berasal dari backend. |
| Integrasi | GET /integrations; PATCH /integrations/:id dengan active. Provider yang memerlukan otorisasi eksternal membutuhkan alur tambahan dari backend. |
| Peran | GET/POST /role-definitions dan PUT /role-definitions/:id. Pratinjau menggunakan data fiktif. Backend menetapkan izin efektif dan menerapkan penyamaran. |
| Audit | GET /audit-logs dengan actor, action, entity, entity_id (cakupan organisasi), from, to, page dan per_page. entity pada baris adalah jenis objek; entity_id pada baris adalah ID objek audit. Ekspor menelusuri semua halaman sesuai filter. |
| Privasi | GET /privacy dan GET /me/privacy mengembalikan grup requests, consents, incidents yang dipaginasi serta retention. POST /me/privacy/requests menerima kind dan detail untuk uraian koreksi. PATCH /privacy/requests/:id mencatat penanganan. PUT /privacy/retention dan POST /privacy/incidents menyimpan aturan serta insiden. Tenggat contoh berasal dari fixture. |
| SSO | GET/PUT /sso/settings bertukar providers dan two_step_roles. Penegakan autentikasi Google/Microsoft dan dua langkah dilakukan oleh layanan identitas. |
| Branding | GET/PUT /branding. Domain, URL logo HTTPS, warna dan nama pengirim dapat dipratinjau. Verifikasi DNS dan pengiriman email memerlukan layanan organisasi. |
| Pengembang | GET /developer mengembalikan metadata keys dan hooks. POST /developer/keys mengembalikan secret sekali. DELETE /developer/keys/:id mencabut kunci. POST /developer/webhooks menerima url dan events. PATCH /developer/webhooks/:id mengubah active. POST /developer/webhooks/:id/test mengisi last_status. Pengiriman berjalan di backend. |
| Daftar besar | GET /employees menerima employment_type, entity_id, page, per_page; attendance, leave-requests, payroll-runs/:id/payslips dan inventaris mendukung paginasi. Parameter entity_id=all memilih cakupan gabungan yang diizinkan. |
