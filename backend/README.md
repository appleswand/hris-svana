# Backend HRIS SVANA (Fase 1–4)

Mesin HRIS: database, hitung gaji, PPh 21, BPJS, absensi, cuti, dan hak akses. Berjalan di **Cloudflare Workers**, dengan database **D1** dan penyimpanan berkas **R2** (foto selfie, foto profil, lampiran cuti).

- Kode tanpa library pihak ketiga saat berjalan. Hanya `wrangler` (alat deploy Cloudflare) yang dipasang saat pengembangan.
- Semua alamat API diawali `/api/v1`, sesuai kontrak di `frontend/AGENTS.md`.
- Keputusan kontrak dan jawaban atas `frontend/docs/CONTRACT_REQUESTS.md` ada di [docs/KONTRAK_FASE_1.md](docs/KONTRAK_FASE_1.md), [docs/KONTRAK_FASE_2.md](docs/KONTRAK_FASE_2.md), [docs/KONTRAK_FASE_3.md](docs/KONTRAK_FASE_3.md), dan [docs/KONTRAK_FASE_4.md](docs/KONTRAK_FASE_4.md).

## Isi folder

| Path | Isi |
| --- | --- |
| `src/index.ts` | Titik masuk: CORS, cek token, pencocokan rute, format error |
| `src/routes/` | Endpoint per modul: `core`, `employees`, `time` (absen & cuti), `payroll`, `requests` (Fase 2: alur, lembur, klaim, kasbon, resign), `people` (Fase 2: onboarding, aset, rekrutmen, dokumen, pajak), `assistant` (Fase 3: Tanya Vana, radar kepatuhan), `growth` (Fase 3: kinerja, belajar), `engagement` (Fase 3: pengumuman, survei, apresiasi, aduan anonim), `features` (Fase 3: Dompet, Mode nirlaba), `enterprise` (Fase 4: entitas, konsolidasi, risiko keluar, simulasi biaya), `governance` (Fase 4: peran, audit, privasi, SSO, branding, kunci API, webhook, integrasi) |
| `src/developer.ts` | Scope kunci API dan pengiriman webhook |
| `src/approvals.ts` | Mesin alur persetujuan bertingkat |
| `src/rules/` | Aturan bisnis murni: TER & Pasal 17 (`tax.ts`), BPJS, slip gaji, tanggal & geofence, pembaca XLSX |
| `src/seed.ts` | Data bawaan: komponen gaji, jenis cuti, libur nasional & cuti bersama 2026 |
| `migrations/` | Skema database |
| `test/` | Uji aturan dan uji alur lengkap (D1 tiruan memakai SQLite bawaan Node) |

## Menjalankan tes

Butuh Node.js 22.18 atau lebih baru.

```sh
cd backend
npm test
```

## Memasang ke Cloudflare (sekali saja, dari MacBook)

**Cara mudah:** buka aplikasi **Terminal**, lalu jalankan:

```sh
git clone https://github.com/appleswand/hris-svana.git
cd hris-svana/backend
bash scripts/pasang.sh
```

Skrip mengerjakan langkah 1–9 di bawah dan bisa dijalankan ulang bila terhenti. Kunci rahasia dan token Pemilik disimpan otomatis di aplikasi **Keychain Access** (cari "hris-svana"). Setelah selesai, lanjutkan langkah 10.

**Cara manual:** jalankan perintah ini satu per satu di **Terminal**. Ganti teks dalam `< >` dengan milik Anda.

1. Ambil kode terbaru dan masuk ke folder backend:
   ```sh
   git clone https://github.com/appleswand/hris-svana.git
   cd hris-svana/backend
   npm install
   ```
2. Masuk ke akun Cloudflare (browser akan terbuka):
   ```sh
   npx wrangler login
   ```
3. Buat database, lalu salin `database_id` yang muncul ke file `wrangler.toml` (menggantikan `ISI_DARI_PERINTAH_wrangler_d1_create`):
   ```sh
   npx wrangler d1 create hris-svana
   ```
4. Buat tempat penyimpanan berkas. Jika diminta, aktifkan R2 dulu di dashboard Cloudflare (ada kuota gratis, tetapi Cloudflare bisa meminta data pembayaran):
   ```sh
   npx wrangler r2 bucket create hris-svana-files
   ```
5. Buat tabel database:
   ```sh
   npm run db:migrate
   ```
6. Isi tiga rahasia. Untuk `DATA_KEY` dan `SETUP_TOKEN`, buat teksnya dulu, simpan di pengelola kata sandi, lalu tempel saat `wrangler` memintanya:
   ```sh
   openssl rand -base64 32
   npx wrangler secret put DATA_KEY
   openssl rand -hex 16
   npx wrangler secret put SETUP_TOKEN
   openssl rand -base64 32 | npx wrangler secret put SIGNING_KEY
   ```
   **Penting:** `DATA_KEY` mengunci NIK, NPWP, dan nomor rekening. Jika kunci ini hilang atau diganti, data tersebut tidak bisa dibaca lagi. Jangan pernah membagikannya atau menaruhnya di GitHub.
7. Di `wrangler.toml`, ubah `ALLOWED_ORIGINS` menjadi alamat tampilan Anda, misalnya `"https://hris-svana.pages.dev"`.
8. Pasang:
   ```sh
   npm run deploy
   ```
   Catat alamat yang muncul, misalnya `https://hris-svana-api.<akun>.workers.dev`.
9. Siapkan perusahaan dan akun pemilik (hanya bisa sekali):
   ```sh
   curl -X POST https://hris-svana-api.<akun>.workers.dev/api/v1/setup \
     -H "Authorization: Bearer <SETUP_TOKEN>" -H "Content-Type: application/json" \
     -d '{"company_name":"Yayasan Sava Vana Nawa","owner_name":"<Nama Anda>"}'
   ```
   Jawabannya berisi `token`. Simpan di pengelola kata sandi. Token ini dipakai untuk masuk sebagai Pemilik.
10. Sambungkan tampilan: di Cloudflare Pages (proyek frontend) > Settings > Environment variables, isi `VITE_USE_MOCK=false` dan `VITE_API_URL=https://hris-svana-api.<akun>.workers.dev`. Lalu deploy ulang tampilan.

## Memperbarui mesin ke versi terbaru

Setiap ada perubahan baru di `main` (misalnya Fase 4), jalankan di Terminal:

```sh
cd hris-svana
git pull
cd backend
bash scripts/pasang.sh
```

Skrip akan menambah tabel baru, memasang ulang mesin, dan melewati langkah yang sudah selesai (rahasia dan akun Pemilik tidak dibuat ulang).

## Membuat akun karyawan

Fase 1 belum punya layar kelola akun. Sementara ini, buat lewat Terminal memakai token Pemilik:

```sh
curl -X POST https://hris-svana-api.<akun>.workers.dev/api/v1/users \
  -H "Authorization: Bearer <TOKEN_PEMILIK>" -H "Content-Type: application/json" \
  -d '{"role":"karyawan","employee_id":"<ID_KARYAWAN>"}'
```

Token di jawaban hanya muncul sekali. Kirim ke karyawan lewat jalur pribadi. Token yang bocor bisa diganti dengan `POST /api/v1/users/<id>/tokens`.

## Aturan yang perlu diperbarui berkala

| Aturan | Tempat | Kapan diperbarui |
| --- | --- | --- |
| Batas upah Jaminan Pensiun | tabel `rule_values`, kunci `jp_wage_cap` | Setiap BPJS mengumumkan batas baru (biasanya Maret) |
| Batas upah BPJS Kesehatan | tabel `rule_values`, kunci `kes_wage_cap` | Bila pemerintah mengubahnya |
| UMK dan tarif JKK perusahaan | `PATCH /api/v1/company` (`umk`, `jkk_rate`) | Tiap awal tahun |
| Tabel TER dan tarif Pasal 17 | `src/rules/tax.ts` | Bila PP/PMK berubah |
| Libur nasional & cuti bersama | `PUT /api/v1/holidays` | Setiap SKB 3 Menteri terbit |

Contoh menambah batas upah JP baru (angka contoh, cek pengumuman resmi):

```sh
npx wrangler d1 execute hris-svana --remote --command \
  "INSERT INTO rule_values (key, effective_from, value) VALUES ('jp_wage_cap', '2027-03-01', 11000000)"
```

## Batas yang perlu diketahui

- **Pengenalan wajah belum ada.** Selfie disimpan untuk diperiksa manusia; `face_match` selalu `belum`.
- **PPh 21 dihitung otomatis hanya untuk pegawai tetap** (PKWTT/PKWT bulanan). Pegawai harian, magang, dan relawan diberi catatan untuk dihitung manual.
- **Belum ada:** PPh 21 DTP, karyawan keluar di tengah tahun (masa pajak terakhir selain Desember), upah lembur di slip gaji, potongan tidak hadir, template impor resmi Coretax (baru rekap CSV), PDF slip, OCR struk, skor AI kandidat, dan tanda tangan elektronik tersertifikasi.
- **Periode payroll mengikuti bulan kalender.** Tanggal tutup payroll baru disimpan, belum dipakai menghitung.
- **Login memakai token akses**, sesuai layar login di frontend. Login dengan nomor WhatsApp atau email + OTP bisa ditambahkan nanti.
- **Tanya Vana belum memakai AI.** Vana mengenali beberapa topik (cuti, slip gaji, kehadiran, lembur, kontrak, radar) dan menjawab dari data penanya. Pertanyaan lain dijawab "belum mengenali". Ringkasan bukti kinerja juga ringkasan data, bukan analisis AI.
- **Fitur yang belum punya layar:** tombol menyalakan Dompet/Mode nirlaba (khusus Pemilik), katalog kursus, dan form tujuan OKR. Mesinnya sudah ada (`PATCH /company`, `/courses`, `/objectives`); layarnya diminta ke tampilan di `docs/KONTRAK_FASE_3.md`.
- **Dompet** belum mentransfer uang dan belum punya modul koperasi. EWA dicatat sebagai kasbon yang menunggu persetujuan lalu dipotong di gaji; donasi baru dicatat, belum dipotong dari gaji. Sebelum dinyalakan, minta tinjauan hukum soal EWA (OJK) dan biaya.
- **Fase 4 enterprise baru sebagian nyata.** Yang berjalan: entitas & konsolidasi, simulasi biaya dari data gaji, aturan tampil field per peran, log audit, permintaan & insiden privasi, kunci API hanya-baca, dan webhook bertanda tangan. Yang **belum**: sambungan langsung ke bank/akuntansi/Coretax/BPJS, peran khusus, login Google/Microsoft dan dua langkah (pakai Cloudflare Access), verifikasi domain & email branding, penghapusan data otomatis sesuai masa simpan, payroll & pajak terpisah per entitas, dan pembatasan entitas per akun. Skor risiko keluar berbasis aturan, bukan AI.
- **Survei anonim tidak bisa mencegah respons ganda**, karena identitas sengaja tidak disimpan. Hasil baru tampil setelah 3 respons.
- **Hitungan pajak dan BPJS sudah diuji dengan contoh**, tetapi wajib dicocokkan dengan konsultan pajak atau payroll lama, setidaknya 2 bulan paralel, sebelum dipakai menggaji orang.
