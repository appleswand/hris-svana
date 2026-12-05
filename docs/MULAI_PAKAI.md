# Mulai pakai HRIS SVANA

Urutan penyiapan setelah HRIS terpasang. Ikuti dari atas ke bawah, karena tiap langkah membutuhkan langkah sebelumnya.

## Pemilik: siapkan pengelola harian

Akun **Pemilik** dibuat untuk memantau. Pekerjaan harian, seperti menambah karyawan dan menghitung gaji, dikerjakan akun **Admin HR**.

1. Masuk sebagai Pemilik.
2. Buka **Organisasi → Akun pengguna**, lalu klik **Buat akun**.
3. Kosongkan pilihan karyawan, lalu isi nama, email atau nomor WhatsApp, dan peran **Admin HR**.
4. Kata sandi sementara muncul **sekali**. Berikan ke orangnya lewat jalur pribadi. Ia wajib menggantinya saat pertama masuk.

Bila Anda sendiri yang mengelola HR, buat akun Admin HR untuk diri Anda dengan email atau nomor yang berbeda dari akun Pemilik.

## Admin HR: isi data dasar

| Urutan | Menu | Isi |
| --- | --- | --- |
| 1 | Keuangan → Pengaturan | Nama perusahaan, tanggal tutup payroll, dan kalender libur. |
| 2 | Organisasi → Struktur organisasi | Unit kerja, lalu jabatan di tiap unit. |
| 3 | Organisasi → Lokasi kerja | Alamat kantor, titik peta, dan radius absen. Opsional: **Absen QR (kiosk)** untuk tablet/HP di kantor. |
| 4 | Operasional → Jadwal dan sif | Jam kerja (sif), lalu jadwal mingguan. |
| 5 | Organisasi → Karyawan | Tambah satu per satu, atau **Impor Excel** untuk banyak karyawan sekaligus. Isi juga NIK, NPWP, rekening, dan atasan langsung. |
| 6 | Karyawan → (nama) → Gaji & Bank | **Gaji pokok dan tunjangan tetap.** Tanpa ini, payroll bernilai Rp0. |
| 7 | Organisasi → Akun pengguna | Buat akun untuk tiap karyawan, lalu pilih nama karyawannya agar akun tersambung ke data absen, cuti, dan slip. |
| 8 | Layanan HR → Alur persetujuan | Opsional. Tanpa alur khusus, persetujuan masuk ke atasan langsung. |
| 9 | Organisasi → Proyek dan program | Opsional. Untuk kontraktor (proyek), yayasan (program), ritel/F&B (outlet), sekolah (kelas). Isi anggaran bulanan agar biaya SDM bisa dibandingkan. |
| 10 | Organisasi → Lisensi profesi | Opsional. STR/SIP tenaga kesehatan, SIO operator, sertifikat guru, dll. Masuk radar kepatuhan 60 hari sebelum habis. |
| 11 | Pengembangan → Peraturan dan SOP | Unggah Peraturan Perusahaan dan SOP agar Vana bisa menjawab pertanyaan karyawan dengan mengutip pasalnya. |
| 12 | Keuangan → Pengaturan → Format keuangan | Samakan urutan kolom file transfer dengan template unggah massal bank Anda, dan isi kode akun sesuai software akuntansi. |

## KPI dan laporan harian

1. Admin HR membuka **Pengembangan → Kinerja → OKR**, lalu klik **Buat tujuan dan KPI**.
2. Untuk setiap target, pilih sumber angkanya:
   - **Dari laporan harian**: angka diisi karyawan setiap hari, lalu dihitung setelah divalidasi atasan.
   - **% kehadiran** atau **% tepat waktu**: dihitung otomatis dari absensi.
   - **Diisi manual**.
3. Isi bobot tiap target. Target dengan bobot lebih besar lebih berpengaruh pada progres.
4. Karyawan mengisi **Laporan harian** di HP. Atasan langsung memvalidasi lewat menu yang sama (tab **Perlu validasi**) atau lewat **Pengembangan → Laporan harian**.

## Pemilik: kebijakan yang mengubah hak karyawan

Buka **Keuangan → Pengaturan → Kebijakan Pemilik**:
- **Potong gaji untuk alpa dan cuti tanpa upah.** Nyalakan hanya bila aturannya tertulis di Peraturan Perusahaan atau perjanjian kerja.
- **Wajibkan cek wajah hidup.** Minta persetujuan tertulis karyawan dulu, karena data wajah termasuk data pribadi spesifik.
- **Unduh cadangan database.** Cadangan dibuat setiap malam. Simpan salinannya di tempat aman.
- **Jenis organisasi.** Mengubah istilah menu dan modul yang disarankan.
- **Gunakan AI untuk Vana.** Jawaban AI bisa keliru; Vana selalu menyebut pasal sumbernya. Biaya di atas kuota gratis Cloudflare ditagih ke akun Anda.
- **Kirim notifikasi lewat WhatsApp.** Perlu token Fonnte yang sudah dipasang (lihat `PANDUAN_PASANG.md`).

Menu **Analitik Pemilik** merangkum biaya SDM per unit dan proyek, tren lembur, kehadiran, dan perputaran karyawan.

## Karyawan: pasang di HP

1. Buka alamat HRIS di browser HP.
2. Masuk dengan email/nomor WhatsApp dan kata sandi sementara, lalu buat kata sandi sendiri.
3. Pasang ke layar HP:
   - Android (Chrome): menu ⋮, lalu **Tambahkan ke layar utama**.
   - iPhone (Safari): tombol Bagikan, lalu **Tambah ke Layar Utama**.
4. Absen dari menu **Absen**. Izinkan akses lokasi dan kamera saat diminta. Bila kantor memakai kiosk QR, buka **Absen QR** lalu pindai kode di layar kiosk.
5. Opsional: buka **Profil → Akun saya**, nyalakan **Notifikasi di HP** agar persetujuan dan slip langsung masuk. Di iPhone, ini hanya bisa setelah langkah 3.

## Payroll pertama

1. Buka **Keuangan → Penggajian** dan buat periode, misalnya `2026-12`.
2. Klik **Hitung**, lalu periksa daftar anomali.
3. **Bandingkan hasilnya dengan hitungan yang biasa Anda pakai**, terutama PPh 21 dan BPJS. Lakukan minimal untuk periode pertama.
4. Bila sudah cocok, minta **orang lain** (Pemilik atau Admin HR lain) membuka periode itu dan klik **Setujui dan kunci**. Orang yang menghitung tidak bisa mengunci sendiri, untuk mencegah kecurangan. Setelah dikunci, angka tidak bisa diubah.
5. Untuk bulan THR, centang **Bayarkan THR di periode ini** saat membuat periode. Komisi, honor per jam, dan borongan diisi di **Keuangan → Upah variabel** sebelum klik **Hitung**.
6. Unduh file transfer bank dan **jurnal akuntansi**, lalu klik **Kirim slip**. Slip muncul di aplikasi karyawan.

## Keamanan

- Jangan berbagi akun. Tiap orang punya akunnya sendiri, dan semua perubahan tercatat di **Log audit**.
- Karyawan yang keluar: buka **Akun pengguna**, klik **Nonaktifkan**. Ia langsung keluar dari semua perangkat.
- Lupa kata sandi: Admin HR membuka **Akun pengguna** dan klik **Atur ulang sandi**.
