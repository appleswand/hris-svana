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
| Jadwal dan kehadiran | Sif dan jadwal mingguan. Absen dari HP dengan GPS, akurasi lokasi, dan selfie dari kamera langsung. Absen offline tercatat dan ditandai untuk ditinjau. Lokasi absen pulang ikut dicatat. Alpa ditandai otomatis setiap malam. Admin meninjau absen bertanda sambil membandingkan selfie dengan foto profil. Koreksi absen lewat persetujuan. |
| Cuti dan izin | Jenis cuti, saldo, lampiran, dan persetujuan atasan. Kalender libur nasional dan cuti bersama 2026 sudah terisi. |
| Penggajian | Gaji tetap per karyawan, upah lembur (1/173), THR (penuh atau prorata), prorata masuk/keluar, potongan hari tanpa upah (pilihan Pemilik). PPh 21: TER, masa pajak terakhir (Desember atau bulan berhenti), TER harian, dan bukan pegawai. BPJS dengan batas upah terbaru. **Pemisahan tugas:** yang menghitung tidak bisa mengunci sendiri. Perubahan rekening dan gaji ditandai dan diberitahukan ke karyawan. Keluaran: slip, file transfer bank, jurnal akuntansi, laporan PPh 21 dan BPJS, CSV Coretax. |
| Layanan HR | Alur persetujuan bertingkat, kotak masuk persetujuan, dan lembur dengan batas jam. Juga tersedia: inventaris aset, onboarding/offboarding dengan daftar tugas, perkiraan pesangon, surat dari templat, rekrutmen dengan halaman lowongan publik, dan surat penawaran. |
| Pengembangan dan KPI | KPI/OKR dengan bobot. Angka KPI bisa dari laporan harian (dihitung setelah divalidasi atasan), dari % kehadiran, dari % tepat waktu, atau diisi manual. Ada laporan harian di HP dengan bukti foto atau dokumen, halaman "KPI saya", penilaian 360, 9-box, katalog belajar, radar kepatuhan, pengumuman, survei, apresiasi, dan aduan anonim. |
| Tata kelola | Cadangan database otomatis setiap malam (disimpan 30 hari, bisa diunduh Pemilik), penghapusan selfie otomatis sesuai masa simpan, header keamanan (CSP). Log audit otomatis untuk setiap perubahan, pusat privasi (permintaan data pribadi, persetujuan, insiden, masa simpan), kunci API baca-saja, dan webhook bertanda tangan. |
| Banyak entitas | Satu akun bisa memuat beberapa badan hukum, dengan ringkasan gabungan. |
| Tampilan | Mode kaca terang dan gelap, Bahasa Indonesia dan Inggris. Aplikasi karyawan bisa dipasang di layar HP (PWA). |

## Terbatas

| Fitur | Batasannya |
| --- | --- |
| Asisten "Vana" | Berbasis aturan, **bukan AI**. Vana menjawab topik tetap (saldo cuti, slip, kehadiran, lembur, kebijakan) dari data Anda. |
| Skor rekrutmen, risiko keluar, ringkasan kinerja | Dihitung dari aturan dan bobot tetap, bukan model prediksi. Label di layar sudah ditulis jujur. |
| Kirim slip dan notifikasi | Slip dan notifikasi muncul di aplikasi. Untuk WhatsApp/email, setiap notifikasi dikirim lewat webhook (`notification.created`, berisi nomor WA dan email) ke layanan pilihan Anda, misalnya Fonnte, Zapier, atau n8n. Akun layanan itu disiapkan sendiri. |
| Baca struk (OCR) | Belum membaca struk. Karyawan mengisi nominal sendiri. |
| Tanda tangan dokumen | Tanda tangan elektronik **sederhana** (dicatat waktu, IP, dan akun). Belum tersertifikasi, jadi tidak setara meterai elektronik atau TTE tersertifikasi. |
| SSO Google/Microsoft | Pilihan hanya disimpan. Belum dipakai untuk masuk. |
| Integrasi (akuntansi, bank, dll.) | Belum ada sambungan langsung. Pertukaran data lewat ekspor CSV, kunci API, dan webhook. |
| Peran khusus | Hanya 4 peran bawaan. Peran buatan sendiri belum didukung. |
| Dompet karyawan (EWA) | Menghitung batas tarik gaji lebih awal dan mencatat pengajuan. **Tidak** mencairkan uang. Modul koperasi belum ada. |
| Nama domain sendiri | Pengaturan merek (logo, warna) berfungsi. Domain sendiri dipasang manual di Cloudflare. |

## Belum ada

- Tes dengan data sungguhan (pilot), serta pemeriksaan konsultan pajak dan ketenagakerjaan.
- Aplikasi di Google Play/App Store. Saat ini HRIS dipasang dari browser ke layar HP Android dan iPhone; jalur ke toko aplikasi ada di `APLIKASI_HP.md`.
- Pencocokan wajah otomatis (siapa orangnya). Yang tersedia adalah cek wajah hidup (kedip) di HP, sebagai pilihan Pemilik, ditambah peninjauan selfie oleh admin. Cek di HP mempersulit kecurangan, tetapi belum sekuat verifikasi wajah dari penyedia eKYC.
- Deteksi aplikasi fake GPS. Aplikasi web tidak bisa mendeteksinya; hanya aplikasi Android asli yang bisa.
- Pemasangan satu klik untuk pembeli. Saat ini pemasangan butuh Mac dan akun Cloudflare; lihat `PANDUAN_PASANG.md`.
