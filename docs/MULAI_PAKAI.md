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
| 3 | Organisasi → Lokasi kerja | Alamat kantor, titik peta, dan radius absen. |
| 4 | Operasional → Jadwal dan sif | Jam kerja (sif), lalu jadwal mingguan. |
| 5 | Organisasi → Karyawan | Tambah satu per satu, atau **Impor Excel** untuk banyak karyawan sekaligus. Isi juga NIK, NPWP, rekening, dan atasan langsung. |
| 6 | Karyawan → (nama) → Gaji & Bank | **Gaji pokok dan tunjangan tetap.** Tanpa ini, payroll bernilai Rp0. |
| 7 | Organisasi → Akun pengguna | Buat akun untuk tiap karyawan, lalu pilih nama karyawannya agar akun tersambung ke data absen, cuti, dan slip. |
| 8 | Layanan HR → Alur persetujuan | Opsional. Tanpa alur khusus, persetujuan masuk ke atasan langsung. |

## Karyawan: pasang di HP

1. Buka alamat HRIS di browser HP.
2. Masuk dengan email/nomor WhatsApp dan kata sandi sementara, lalu buat kata sandi sendiri.
3. Pasang ke layar HP:
   - Android (Chrome): menu ⋮, lalu **Tambahkan ke layar utama**.
   - iPhone (Safari): tombol Bagikan, lalu **Tambah ke Layar Utama**.
4. Absen dari menu **Absen**. Izinkan akses lokasi dan kamera saat diminta.

## Payroll pertama

1. Buka **Keuangan → Penggajian** dan buat periode, misalnya `2026-12`.
2. Klik **Hitung**, lalu periksa daftar anomali.
3. **Bandingkan hasilnya dengan hitungan yang biasa Anda pakai**, terutama PPh 21 dan BPJS. Lakukan minimal untuk periode pertama.
4. Bila sudah cocok, klik **Kunci**. Setelah dikunci, angka tidak bisa diubah.
5. Unduh file transfer bank, lalu klik **Kirim slip**. Slip muncul di aplikasi karyawan.

## Keamanan

- Jangan berbagi akun. Tiap orang punya akunnya sendiri, dan semua perubahan tercatat di **Log audit**.
- Karyawan yang keluar: buka **Akun pengguna**, klik **Nonaktifkan**. Ia langsung keluar dari semua perangkat.
- Lupa kata sandi: Admin HR membuka **Akun pengguna** dan klik **Atur ulang sandi**.
