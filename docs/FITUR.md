# Daftar fitur HRIS SVANA, apa adanya

Status per Desember 2026. Ada tiga kelompok:

- **Siap** — layar dan mesinnya sudah tersambung, dan lulus tes otomatis. **Belum** diuji dengan data perusahaan sungguhan.
- **Terbatas** — fiturnya ada, tetapi sebagian hanya mencatat atau masih manual.
- **Belum ada** — jangan dijanjikan ke pembeli.

> Angka gaji, PPh 21, BPJS, lembur, dan pesangon dihitung mengikuti aturan yang ditulis di kode. Hasilnya **belum diperiksa konsultan pajak atau ketenagakerjaan**. Sebelum dipakai untuk membayar gaji sungguhan, bandingkan dulu dengan hitungan yang biasa Anda pakai, minimal satu periode.

## Siap

| Area | Isi |
| --- | --- |
| Masuk dan akun | Masuk dengan email atau nomor WhatsApp + kata sandi. Kata sandi sementara wajib diganti saat pertama masuk. Akun terkunci 15 menit setelah 5 kali salah. Admin HR dan Pemilik bisa membuat akun, mengatur ulang sandi, mengubah peran, dan menonaktifkan akun. Tersedia 4 peran: karyawan, manajer, admin HR, pemilik. |
| Organisasi | Unit kerja, jabatan, lokasi kerja (titik peta + radius), data karyawan, dan impor dari Excel. NIK, NPWP, dan rekening disimpan terenkripsi dan selalu tampil tersamar. |
| Kontrak | Kontrak PKWT/PKWTT, dengan peringatan kontrak yang segera berakhir. |
| Jadwal dan kehadiran | Sif, jadwal mingguan, absen dari HP dengan GPS + selfie. Absen tetap tercatat saat sinyal hilang dan dikirim ulang begitu online. Ada koreksi absen dengan persetujuan. |
| Cuti dan izin | Jenis cuti, saldo, lampiran, dan persetujuan atasan. Kalender libur nasional dan cuti bersama 2026 sudah terisi. |
| Penggajian | Rangkaian proses: komponen gaji, gaji tetap per karyawan, hitung, cek anomali, kunci, slip di aplikasi karyawan. Keluaran: file transfer bank, laporan PPh 21 dan BPJS, ekspor CSV untuk Coretax. Reimbursement dan kasbon yang disetujui otomatis masuk slip. |
| Layanan HR | Alur persetujuan bertingkat, kotak masuk persetujuan, dan lembur dengan batas jam. Juga tersedia: inventaris aset, onboarding/offboarding dengan daftar tugas, perkiraan pesangon, surat dari templat, rekrutmen dengan halaman lowongan publik, dan surat penawaran. |
| Pengembangan | Kinerja/OKR, katalog belajar, radar kepatuhan (kontrak, dokumen, dll.), pengumuman, survei, apresiasi, dan aduan anonim. |
| Tata kelola | Log audit otomatis untuk setiap perubahan, pusat privasi (permintaan data pribadi, persetujuan, insiden, masa simpan), kunci API baca-saja, dan webhook bertanda tangan. |
| Banyak entitas | Satu akun bisa memuat beberapa badan hukum, dengan ringkasan gabungan. |
| Tampilan | Mode kaca terang dan gelap, Bahasa Indonesia dan Inggris. Aplikasi karyawan bisa dipasang di layar HP (PWA). |

## Terbatas

| Fitur | Batasannya |
| --- | --- |
| Asisten "Vana" | Berbasis aturan, **bukan AI**. Vana menjawab topik tetap (saldo cuti, slip, kehadiran, lembur, kebijakan) dari data Anda. |
| Skor rekrutmen, risiko keluar, ringkasan kinerja | Dihitung dari aturan dan bobot tetap, bukan model prediksi. Label di layar sudah ditulis jujur. |
| Kirim slip gaji | Slip muncul di aplikasi karyawan, disertai notifikasi di aplikasi. **Belum** dikirim lewat email atau WhatsApp. |
| Baca struk (OCR) | Belum membaca struk. Karyawan mengisi nominal sendiri. |
| Tanda tangan dokumen | Tanda tangan elektronik **sederhana** (dicatat waktu, IP, dan akun). Belum tersertifikasi, jadi tidak setara meterai elektronik atau TTE tersertifikasi. |
| SSO Google/Microsoft | Pilihan hanya disimpan. Belum dipakai untuk masuk. |
| Integrasi (akuntansi, bank, dll.) | Belum ada sambungan langsung. Pertukaran data lewat ekspor CSV, kunci API, dan webhook. |
| Peran khusus | Hanya 4 peran bawaan. Peran buatan sendiri belum didukung. |
| Dompet karyawan (EWA) | Menghitung batas tarik gaji lebih awal dan mencatat pengajuan. **Tidak** mencairkan uang. Modul koperasi belum ada. |
| Nama domain sendiri | Pengaturan merek (logo, warna) berfungsi. Domain sendiri dipasang manual di Cloudflare. |

## Belum ada

- Tes dengan data sungguhan (pilot), serta pemeriksaan konsultan pajak dan ketenagakerjaan.
- Pengiriman email/WhatsApp otomatis.
- Aplikasi Android/iOS di toko aplikasi. Yang tersedia adalah aplikasi web yang bisa dipasang di layar HP.
- Pengenalan wajah. Selfie hanya disimpan sebagai bukti, tidak dicocokkan otomatis.
- Pemasangan satu klik untuk pembeli. Saat ini pemasangan butuh Mac dan akun Cloudflare; lihat `PANDUAN_PASANG.md`.
