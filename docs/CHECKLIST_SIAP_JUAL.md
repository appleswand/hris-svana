# Daftar periksa sebelum HRIS SVANA dijual

Status per 5 Desember 2026. Centang bila sudah selesai.

## Sudah dikerjakan

- [x] Mesin (backend) dan tampilan (frontend) Fase 1–4 tersambung dan berjalan di Cloudflare.
- [x] Masuk dengan email/WhatsApp + kata sandi; kelola akun; kata sandi sementara wajib diganti.
- [x] Instalasi baru bisa diisi lewat tampilan: menambah unit, jabatan, karyawan (lengkap dengan NIK, NPWP, rekening, atasan) dan gaji tetap.
- [x] Tampilan mode kaca dan logo baru.
- [x] Label jujur: tidak ada klaim AI untuk fitur yang berbasis aturan.
- [x] Tes otomatis lulus di GitHub Actions pada setiap perubahan.
- [x] Dokumen: `FITUR.md`, `PANDUAN_PASANG.md`, `MULAI_PAKAI.md`, `LISENSI.md`, draf legal di `legal/`, dan bahan halaman produk.

- [x] Absensi diperketat: kamera langsung, akurasi GPS, tanda offline dan lokasi pulang, alpa otomatis, peninjauan selfie, cek wajah hidup opsional.
- [x] Payroll lengkap: lembur, THR, prorata keluar, hari tanpa upah, PPh 21 resign, harian, dan bukan pegawai, batas JP 2026, jurnal akuntansi.
- [x] Pemisahan tugas payroll; perubahan rekening dan gaji ditandai.
- [x] KPI otomatis dari laporan harian dan absensi, dengan validasi atasan.
- [x] Cadangan database harian dan header keamanan.
- [x] Aplikasi bisa dipasang di Android dan iPhone dari browser (`APLIKASI_HP.md`).

## Wajib dikerjakan Pemilik

- [ ] **Jalankan pembaruan mesin** (lihat laporan pagi). Pembaruan ini menambah tabel akun dan login kata sandi.
- [ ] **Pilot internal 2–3 bulan** dengan data SVANA sendiri. Minimal satu siklus penuh: absen, cuti, lembur, lalu payroll dikunci dan dibayar.
- [ ] **Cocokkan payroll** dengan hitungan manual atau konsultan pajak, untuk PPh 21 (TER dan Desember), BPJS, dan lembur.
- [ ] **Tinjauan ahli hukum** untuk `LISENSI.md` dan semua file di `legal/`.
- [ ] **Putuskan harga dan paket.** Usulan ada di `HALAMAN_PRODUK.md`.
- [ ] **Pasang halaman produk** di svana.id, dengan klaim sebatas `FITUR.md` bagian "Siap".
- [ ] **Jadikan repo GitHub `appleswand/hris-svana` privat.** Saat ini repo **publik**, jadi siapa pun bisa mengunduh kodenya gratis. Caranya: GitHub → repo → Settings → General → Danger Zone → Change visibility. Setelah itu, pastikan build Cloudflare masih berjalan.
- [ ] **Tentukan cara mengirim kode ke pembeli**: file ZIP atau undangan ke repo privat.
- [ ] **1–2 pembeli percontohan** dengan harga khusus, dipasangkan oleh SVANA, sebelum dijual bebas.

## Sebaiknya (meningkatkan nilai jual)

- [ ] Sambungkan webhook `notification.created` ke layanan WhatsApp/email (Fonnte, Zapier, atau n8n) dengan akun Anda sendiri.
- [ ] Pemasangan satu perintah untuk Windows, atau layanan pasang dari svana.id.
- [ ] Demo publik dengan data contoh, agar calon pembeli bisa mencoba tanpa memasang. Tampilan sudah punya mode demo (`VITE_USE_MOCK=true`); tinggal dipasang sebagai Worker terpisah.
- [ ] Layar yang masih kurang: kelola entitas, katalog kursus, pengaturan Dompet/Nirlaba, dan pesan "hasil survei muncul setelah 3 respons".
- [ ] Google Play/App Store (`APLIKASI_HP.md`): akun developer atas nama perusahaan.
- [ ] Verifikasi wajah dari penyedia eKYC (pencocokan identitas), bila pembeli membutuhkan.
- [ ] Peran khusus, SSO sungguhan, sambungan akuntansi/bank.
