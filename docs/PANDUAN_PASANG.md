# Panduan pasang HRIS SVANA

Panduan ini untuk pembeli yang memasang HRIS di akun Cloudflare milik sendiri. Data karyawan tersimpan di akun Anda, bukan di server SVANA.

Waktu: sekitar 30–45 menit. Bila ingin dipasangkan, pilih paket "dipasangkan" saat membeli.

## Yang perlu disiapkan

1. **Mac** dengan macOS terbaru. Skrip pemasangan saat ini khusus macOS.
2. **Node.js versi LTS** dari https://nodejs.org. Unduh, klik dua kali, lalu ikuti petunjuknya.
3. **Akun Cloudflare** (gratis) di https://dash.cloudflare.com/sign-up.
4. **Folder kode HRIS SVANA** dari SVANA, berupa file ZIP atau akses GitHub.

> Biaya Cloudflare: paket gratis biasanya cukup untuk mencoba dan untuk organisasi kecil. Paket gratis membatasi waktu proses per permintaan, sehingga masuk dengan kata sandi bisa sesekali gagal. Bila itu terjadi, lihat bagian "Masalah umum". Untuk pemakaian harian, kami menyarankan paket Workers berbayar. Cek harga terbaru di https://www.cloudflare.com/plans/developer-platform/.

## Langkah 1: Pasang mesin (backend)

1. Buka aplikasi **Terminal** (tekan Cmd + Spasi, ketik "Terminal", Enter).
2. Masuk ke folder kode. Contoh bila folder ada di Unduhan:
   ```
   cd ~/Downloads/hris-svana/backend
   ```
3. Jalankan:
   ```
   bash scripts/pasang.sh
   ```
4. Ikuti pertanyaan di layar:
   - Browser terbuka untuk masuk ke Cloudflare. Klik **Allow**.
   - **Alamat tampilan**: kosongkan dulu bila belum ada. Anda bisa mengisinya nanti di Langkah 3.
   - **Membuat tabel database**: bila ditanya `Ok to proceed?`, ketik `y` lalu Enter.
   - **Token Fonnte untuk WhatsApp**: kosongkan (tekan Enter) bila belum punya akun Fonnte. Bisa diisi kapan saja dengan menjalankan skrip ini lagi.
   - **Nama perusahaan**, **jenis organisasi** (pilih nomor 1–7), **nama Anda**, **email atau nomor WhatsApp**, dan **kata sandi**. Kata sandi tidak terlihat saat diketik; itu normal.
5. Di akhir muncul tulisan hijau **"Selesai. Mesin HRIS sudah berjalan."** beserta **Alamat mesin (API)**. Catat alamat itu.

Semua kunci rahasia tersimpan di **Keychain** Mac Anda dengan nama yang diawali `hris-svana`.

> **Penting: jangan hapus Keychain itu dan jangan kirim isinya ke siapa pun.** Kunci `DATA_KEY` dipakai untuk mengenkripsi NIK, NPWP, dan nomor rekening. Bila kunci ini hilang, data tersebut tidak bisa dibuka lagi.

## Langkah 2: Pasang tampilan (frontend)

Masih di Terminal, jalankan baris berikut satu per satu. Ganti `ALAMAT_MESIN` dengan alamat dari Langkah 1.

```
cd ../frontend
npm ci
VITE_API_URL=ALAMAT_MESIN VITE_USE_MOCK=false npm run build
npx wrangler deploy
```

Di akhir muncul alamat tampilan, misalnya `https://hris-svana.NAMA-AKUN.workers.dev`. Inilah alamat yang dibuka karyawan.

## Langkah 3: Sambungkan tampilan ke mesin

```
cd ../backend
bash scripts/pasang.sh
```

Saat ditanya **Alamat tampilan**, tempel alamat dari Langkah 2. Langkah lain otomatis dilewati.

## Langkah 4: Masuk pertama kali

1. Buka alamat tampilan di browser.
2. Masuk dengan email/nomor WhatsApp dan kata sandi dari Langkah 1.
3. Lanjutkan dengan `MULAI_PAKAI.md`.

## Pilihan: WhatsApp, push ke HP, dan AI

- **Push ke HP**: kuncinya dibuat otomatis oleh `pasang.sh`. Tiap pengguna menyalakannya sendiri di **Akun saya**.
- **WhatsApp**: daftar di fonnte.com, sambungkan nomor WhatsApp kantor, salin tokennya, lalu jalankan `bash scripts/pasang.sh` dan tempel token saat ditanya. Setelah itu Pemilik mencentang **Kirim notifikasi lewat WhatsApp** di Pengaturan. Biaya Fonnte dibayar sendiri ke Fonnte.
- **AI untuk Vana**: `pasang.sh` sudah menyambungkan Workers AI. Pemilik tinggal mencentang **Gunakan AI** di Pengaturan, lalu Admin HR mengunggah Peraturan Perusahaan di menu **Pengembangan → Peraturan dan SOP**. Workers AI punya kuota gratis harian; di atas itu ditagih Cloudflare.

## Pilihan: mode langganan (SaaS)

Untuk menjual HRIS sebagai langganan dari satu server Anda sendiri (bukan dipasang di akun pembeli):

```
cd backend
bash scripts/langganan.sh nyalakan
```

Lalu bangun ulang tampilan dengan tambahan `VITE_SIGNUP_ENABLED=true` (lihat Langkah 2). Halaman masuk akan menampilkan **Daftar organisasi baru**. Pelanggan baru mendapat uji coba 14 hari dan maksimal 25 karyawan. Setelah pelanggan membayar (penagihan manual):

```
bash scripts/langganan.sh daftar                              # lihat ID pelanggan
bash scripts/langganan.sh atur ID_PELANGGAN aktif 2027-12-31 50
```

Bila masa paket habis, pelanggan tetap bisa melihat dan mengunduh datanya, tetapi tidak bisa mengubah apa pun. Catatan: semua pelanggan berbagi satu database dan satu `DATA_KEY`. Anda bertindak sebagai pemroses data pribadi milik pelanggan, jadi perjanjian pemrosesan data (UU PDP) perlu disiapkan.

## Memperbarui ke versi baru

```
cd ~/Downloads/hris-svana        # folder kode Anda
git pull                         # atau ganti isi folder dengan ZIP versi baru
cd backend && bash scripts/pasang.sh
cd ../frontend && npm ci && VITE_API_URL=ALAMAT_MESIN VITE_USE_MOCK=false npm run build && npx wrangler deploy
```

Bila ditanya `Ok to proceed?` saat membuat tabel, ketik `y`. Perubahan tabel tidak menghapus data.

## Masalah umum

| Gejala | Yang dilakukan |
| --- | --- |
| Galat `limit of 5 cron triggers` (kode 10072) | Muncul di versi lama skrip. Jalankan `git pull`, lalu `bash scripts/pasang.sh` lagi. Versi baru tidak memakai cron. |
| "Mesin terpasang tetapi belum menjawab" | Tunggu 1 menit, lalu jalankan `bash scripts/pasang.sh` lagi. |
| "Sistem sudah pernah disiapkan" | Perusahaan sudah dibuat sebelumnya. Masuk dengan akun yang dulu dibuat, atau dengan token Pemilik di Keychain (`hris-svana OWNER_TOKEN`). |
| Masuk dengan kata sandi gagal, muncul galat **1102** | Paket Workers gratis kehabisan waktu proses. Pilih salah satu: (a) naik ke paket Workers berbayar, atau (b) di folder `backend` jalankan `echo 30000 \| npx wrangler secret put PASSWORD_ITERATIONS`. Sementara itu Anda tetap bisa masuk lewat "Masuk dengan token akses". |
| Halaman tampil tetapi data tidak muncul | Alamat tampilan belum disambungkan. Ulangi Langkah 3. |
| Lupa kata sandi Pemilik | Masuk lewat "Masuk dengan token akses" memakai token Pemilik dari Keychain. Buka **Akun pengguna**, klik **Atur ulang sandi** di baris Anda, lalu catat kata sandi sementara. Setelah itu masuk lagi dengan kata sandi sementara dan buat kata sandi baru. Token lama tidak berlaku lagi setelah langkah ini. |
