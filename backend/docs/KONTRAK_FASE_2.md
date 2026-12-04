# Kontrak API Fase 2: keputusan backend

Backend mengikuti `frontend/docs/CONTRACT_REQUESTS.md` bagian Fase 2 dan tipe di `frontend/src/types/draft/`. Prefix `/api/v1/draft` dipertahankan supaya tampilan tidak perlu diubah. Field tambahan di respons boleh diabaikan.

## Pola umum

- `GET /draft/:koleksi?scope=admin|team|me`. `admin` butuh peran `admin_hr`/`owner`, `team` butuh `manajer` (bawahan langsung), `me` = milik akun yang login. Tanpa `scope` dianggap `admin`. Scope `public` hanya untuk `jobs`.
- `POST /draft/:koleksi` (JSON) dan `PATCH /draft/:koleksi/:id` mengembalikan entitas. Kolom yang dihitung backend (`hours`, `limit_warning`, `book_value`, `installments`, `apply_url`, `document_url`) diabaikan bila dikirim.
- Pengajuan karyawan (`overtime`, `claims`, `loans`, `resignations`) memakai **multipart** dan selalu atas nama akun yang login; `employee_id` dari tampilan diabaikan.

## Keputusan per modul

| Modul | Keputusan |
| --- | --- |
| Alur | `steps[].condition` hanya `{ field: "nominal", op: ">", value }`. Bila ada beberapa alur aktif untuk satu jenis, yang **terakhir diubah** dipakai. Tanpa alur aktif: 1 langkah atasan langsung (penawaran kerja: Admin HR). Atasan langsung kosong → Admin HR. Langkah dibekukan saat pengajuan dibuat; tugas langkah berikutnya dibuat setelah langkah sebelumnya disetujui. |
| Kotak masuk | `POST /draft/tasks/decide { ids, status, note? }`, maks. 200. Semua tugas diperiksa dulu (masih menunggu, berwenang, lembur sudah disetujui karyawan); satu gagal → tidak ada yang berubah. Tidak boleh memutuskan pengajuan sendiri. Admin HR & Pemilik boleh mengambil alih tugas siapa pun. `ApprovalTask` membawa tambahan `approver_kind`, `approver_ref`. **Cuti Fase 1 kini ikut kotak masuk**; endpoint `/leave-requests/:id/approve|reject` lama tetap jalan dan memakai mesin yang sama. |
| Lembur | Durasi dihitung backend (lewat tengah malam didukung). Ditolak `422 melewati_batas_lembur` bila total sehari > 4 jam atau seminggu > 18 jam (UU 27/2026). `limit_warning` diisi bila total minggu ≥ 16 jam. `GET /draft/overtime/weekly?from=&employee_id=&scope=` → `{ employee_id, week_start (Senin), hours }`, tanpa yang ditolak. |
| OCR struk | `POST /draft/claims/ocr` belum membaca struk: mengembalikan `merchant: ""`, `date: hari ini`, `amount: 0`, `ocr_available: false`. Karyawan mengisi sendiri. Tampilan sebaiknya menulis "Isi data struk" bila `ocr_available` false. |
| Klaim | Multipart `category, merchant, date, amount, receipt` (gambar/PDF ≤ 5 MB). Setelah disetujui, **dibayar otomatis di payroll** berikutnya sebagai "Reimbursement …" (tidak kena PPh 21); `paid: true` setelah periode dikunci. |
| Kasbon | Multipart `principal, reason`. Setelah disetujui, dibuat 1 cicilan penuh di periode payroll berikutnya yang belum dikunci, dan **dipotong otomatis** di slip. Satu kasbon menunggu per karyawan. |
| Resign & offboarding | Multipart `last_day, reason`. Membuat 4 tugas offboarding (aset, serah terima, akses, dokumen). Karyawan hanya bisa menandai `serah_terima` & `dokumen`. `POST /draft/resignations/:id/finish` (admin): harus disetujui dan tidak ada aset dipegang (`409 aset_belum_kembali`). Hasilnya: status `selesai`, karyawan `resign`, akun dinonaktifkan, token dicabut. |
| Pesangon | `GET /draft/severance/:employee_id` (admin). Ada pengajuan resign → alasan resign (tanpa pesangon/UPMK). Tanpa resign → `?reason=phk` (bawaan) dan `?end_date=`. Pengali 1× (UU 27/2026), tabel masa kerja UU 13/2003 Pasal 156 sampai aturan pelaksana terbit, UPH sisa cuti = upah ÷ 21. Upah = komponen dengan `bpjs_base`. |
| Onboarding | `POST /draft/onboarding` (admin). Karyawan hanya bisa menyelesaikan tugas dengan `owner: karyawan`. `POST /draft/onboarding/:id/document` multipart `document` (≤ 10 MB) → tercatat di `uploads` dan tugas selesai. |
| Catatan | `notes`, `maintenance`, `exits`, `uploads`: GET/POST admin, `{ parent_id, text, date? }`. |
| Template | `templates` (surat) dan `checklists` (onboarding): GET/POST/PATCH admin. Isi surat boleh memakai `{{nama}}`, `{{jabatan}}`, `{{gaji}}`, `{{tanggal_mulai}}`, `{{tanggal}}`, `{{perusahaan}}`. |
| Aset | `POST /draft/assets` membutuhkan `code, name, purchase_date` (opsional `category, serial_no, purchase_value, useful_life_months` (bawaan 48), `condition, holder_employee_id`). **Belum ada layar tambah aset** di tampilan. `book_value` garis lurus dihitung backend. PATCH boleh mengirim seluruh objek; hanya kolom yang bisa diubah yang dipakai. |
| Lowongan | `GET /draft/jobs?scope=public` tanpa login (tambah `&company=<id>` bila ada lebih dari satu perusahaan). `apply_url` selalu `/karier/:id`. `POST /draft/jobs/:id/apply` multipart `full_name, email, phone_wa, cv` (harus PDF asli ≤ 10 MB) → `{ received: true }`. |
| Rekrutmen | `ai_score` selalu `null` dan `ai_reasons` kosong sampai Fase 3. Membuat interview memindahkan lamaran dari `baru/screening` ke `interview`. |
| Penawaran | `POST /draft/offers { application_id, template_id, salary, start_date }` membuat surat HTML (`document_url` bertanda tangan, berlaku 1 jam) dan membuka persetujuan `offer`. Pembuat tidak bisa menyetujui sendiri. `send` → `409 belum_disetujui` sampai seluruh langkah disetujui; hasilnya `sign_status: terkirim` dan tahap `offer`. Belum ada pengiriman ke kandidat: HR mengirim tautan/surat sendiri, lalu mencatat hasil lewat `PATCH /draft/offers/:id { sign_status: "ditandatangani" | "ditolak" }` (tahap ikut menjadi `diterima`/`ditolak`). |
| Tanda tangan | Tanda tangan elektronik **sederhana** (tidak tersertifikasi): backend mencatat waktu, IP, perangkat, dan akun. Penanda tangan selalu akun yang login. Untuk perjanjian yang butuh kekuatan hukum lebih, integrasi penyedia tersertifikasi direncanakan nanti. `signers[]` membawa tambahan `signed_at`. |
| Pajak | `GET /draft/taxes` dibuat dari payroll yang sudah dikunci: satu baris `bupot_bulanan` per periode dan satu `a1_tahunan` per tahun (`status: sementara` sampai Desember dikunci). `file_url` = CSV bertanda tangan, berlaku 1 jam, bisa dipakai langsung di `<a download>`. Isinya **rekap** (NIK, bruto, dasar tarif, PPh 21, kode objek 21-100-01), bukan template impor resmi Coretax. |
| Tim | `GET /draft/team?date=` (manajer) → `attendance` hari itu dan `leave` disetujui dalam rentang ±1–2 bulan, hanya bawahan langsung. |

## Masih perlu dari tampilan

1. Layar **tambah aset** (`POST /draft/assets`).
2. Tampilkan `ocr_available: false` dengan jujur ("isi manual").
3. Tombol **catat hasil penawaran** (`PATCH /draft/offers/:id`).
4. Dari kontrak Fase 1 yang belum dipakai: kirim `captured_at` di antrean absen offline, layar data gaji per karyawan, dan layar akun pengguna (lihat `KONTRAK_FASE_1.md`).
