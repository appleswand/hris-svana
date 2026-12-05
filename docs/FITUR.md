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
| Jadwal dan kehadiran | Sif dan jadwal mingguan. Absen dari HP dengan GPS, akurasi lokasi, dan selfie dari kamera langsung. Absen QR kiosk: tablet/HP kantor menampilkan kode yang berganti tiap 30 detik, karyawan memindainya. Kode yang difoto lalu dikirim ke orang lain kedaluwarsa dalam 1 menit, jadi titip absen jauh lebih sulit, tetapi tidak mustahil. Absen offline tercatat dan ditandai untuk ditinjau. Lokasi absen pulang ikut dicatat. Alpa ditandai otomatis setiap hari (saat aplikasi pertama kali dibuka setelah pukul 00.00 WIB). Admin meninjau absen bertanda sambil membandingkan selfie dengan foto profil. Koreksi absen lewat persetujuan. |
| Cuti dan izin | Jenis cuti, saldo, lampiran, dan persetujuan atasan. Kalender libur nasional dan cuti bersama 2026 sudah terisi. |
| Penggajian | Gaji tetap per karyawan, upah lembur (1/173), THR (penuh atau prorata), prorata masuk/keluar, potongan hari tanpa upah (pilihan Pemilik). PPh 21: TER, masa pajak terakhir (Desember atau bulan berhenti), TER harian, dan bukan pegawai. BPJS dengan batas upah terbaru. **Pemisahan tugas:** yang menghitung tidak bisa mengunci sendiri. Perubahan rekening dan gaji ditandai dan diberitahukan ke karyawan. Upah variabel (komisi, honor per jam, borongan) per periode, bisa dikaitkan ke proyek. Kasbon bisa dicicil 1–24 bulan. Keluaran: slip, file transfer bank (urutan kolom, pemisah, dan rekening sumber bisa disamakan dengan template unggah massal bank Anda), jurnal akuntansi dengan tanggal dan kode akun dari bagan akun Anda, laporan PPh 21 dan BPJS, rekap bukti potong dan rekap A1 (CSV). |
| Jenis organisasi | Saat pemasangan dipilih: umum, PT/CV, koperasi, yayasan, sekolah/pesantren, klinik, kontraktor. Istilah menu dan modul yang disarankan menyesuaikan. Modul: proyek/program/outlet/kelas dengan anggaran bulanan, lisensi profesi (STR, SIP, SIO, dll.) yang masuk radar kepatuhan saat mendekati habis, potongan simpanan koperasi sebagai komponen gaji. |
| Analitik Pemilik | Biaya SDM per unit dan per proyek (dibanding anggaran), tren jam lembur 6 bulan, tingkat kehadiran dan keterlambatan, perputaran karyawan 12 bulan. |
| Layanan HR | Alur persetujuan bertingkat, kotak masuk persetujuan, dan lembur dengan batas jam. Juga tersedia: inventaris aset, onboarding/offboarding dengan daftar tugas, perkiraan pesangon, surat dari templat, rekrutmen dengan halaman lowongan publik, dan surat penawaran. |
| Pengembangan dan KPI | KPI/OKR dengan bobot. Angka KPI bisa dari laporan harian (dihitung setelah divalidasi atasan), dari % kehadiran, dari % tepat waktu, atau diisi manual. Ada laporan harian di HP dengan bukti foto atau dokumen, halaman "KPI saya", penilaian 360, 9-box, katalog belajar, radar kepatuhan, pengumuman, survei, apresiasi, dan aduan anonim. |
| Tata kelola | Cadangan database otomatis setiap hari (disimpan 30 hari, bisa diunduh Pemilik), penghapusan selfie otomatis sesuai masa simpan, header keamanan (CSP). Log audit otomatis untuk setiap perubahan, pusat privasi (permintaan data pribadi, persetujuan, insiden, masa simpan), kunci API baca-saja, dan webhook bertanda tangan. |
| Banyak entitas | Satu akun bisa memuat beberapa badan hukum, dengan ringkasan gabungan. |
| Tampilan | Mode kaca terang dan gelap, Bahasa Indonesia dan Inggris. Aplikasi karyawan bisa dipasang di layar HP (PWA). |

## Terbatas

| Fitur | Batasannya |
| --- | --- |
| Asisten "Vana" | Bawaan berbasis aturan: menjawab topik tetap (saldo cuti, slip, kehadiran, lembur) dari data Anda. Admin HR bisa mengunggah Peraturan Perusahaan/SOP; Vana mengutip pasal yang paling cocok. **AI opsional** (Cloudflare Workers AI, dinyalakan Pemilik): jawaban disusun AI dari pasal tersebut, dan manajer mendapat ringkasan laporan harian tim. Jawaban AI bisa keliru; Vana selalu menyebut sumber pasalnya. Belum diuji di akun Cloudflare sungguhan. |
| Skor rekrutmen, risiko keluar, ringkasan kinerja | Dihitung dari aturan dan bobot tetap, bukan model prediksi. Label di layar sudah ditulis jujur. |
| Notifikasi | Muncul di aplikasi. **Push ke HP** bisa dinyalakan tiap pengguna di Akun saya (Android: Chrome; iPhone: iOS 16.4+ dan aplikasi harus dipasang ke layar utama dulu). **WhatsApp** lewat Fonnte: perlu akun dan token Fonnte Anda sendiri, lalu Pemilik menyalakannya di Pengaturan. Layanan lain bisa lewat webhook `notification.created`. Push dan WhatsApp lulus tes otomatis, **belum** dicoba di HP dan akun Fonnte sungguhan. |
| Baca struk (OCR) | Belum membaca struk. Karyawan mengisi nominal sendiri. |
| Tanda tangan dokumen | Tanda tangan elektronik **sederhana** (dicatat waktu, IP, dan akun). Belum tersertifikasi, jadi tidak setara meterai elektronik atau TTE tersertifikasi. |
| SSO Google/Microsoft | Pilihan hanya disimpan. Belum dipakai untuk masuk. |
| Integrasi (akuntansi, bank, dll.) | Belum ada sambungan langsung. Pertukaran data lewat file bank dan jurnal yang formatnya bisa diatur, kunci API, dan webhook. Format persis tiap bank/software belum diuji satu per satu; cocokkan dengan template dari bank Anda. |
| Coretax (e-Bupot) | Rekap bukti potong bulanan dan A1 tahunan dalam CSV. **Bukan** berkas impor resmi Coretax (XML/Excel DJP); salin ke template resmi DJP. |
| Mode langganan (SaaS) | Satu server untuk banyak organisasi: pendaftaran mandiri dengan masa uji coba dan batas jumlah karyawan, paket diatur lewat `scripts/langganan.sh`. **Tanpa** pembayaran otomatis: penagihan dan aktivasi paket dilakukan manual. Mati bawaan. |
| Peran khusus | Hanya 4 peran bawaan. Peran buatan sendiri belum didukung. |
| Dompet karyawan (EWA) | Menghitung batas tarik gaji lebih awal dan mencatat pengajuan. **Tidak** mencairkan uang. Untuk koperasi: potongan simpanan ada sebagai komponen gaji; buku simpanan anggota dan SHU belum ada. |
| Nama domain sendiri | Pengaturan merek (logo, warna) berfungsi. Domain sendiri dipasang manual di Cloudflare. |

## Belum ada

- Tes dengan data sungguhan (pilot), serta pemeriksaan konsultan pajak dan ketenagakerjaan.
- Aplikasi di Google Play/App Store. Saat ini HRIS dipasang dari browser ke layar HP Android dan iPhone; jalur ke toko aplikasi ada di `APLIKASI_HP.md`.
- Pencocokan wajah otomatis (siapa orangnya). Yang tersedia adalah cek wajah hidup (kedip) di HP, sebagai pilihan Pemilik, ditambah peninjauan selfie oleh admin. Cek di HP mempersulit kecurangan, tetapi belum sekuat verifikasi wajah dari penyedia eKYC.
- Deteksi aplikasi fake GPS. Aplikasi web tidak bisa mendeteksinya; hanya aplikasi Android asli yang bisa.
- Pembayaran langganan otomatis (payment gateway). Perlu akun Midtrans/Xendit atas nama PT Anda.
- Pemasangan satu klik untuk pembeli. Saat ini pemasangan butuh Mac dan akun Cloudflare; lihat `PANDUAN_PASANG.md`.
