# Fase 1 MVP HRIS Svana

## Ringkasan

Membangun frontend berbasis kontrak v0.1 dengan dua area dalam satu aplikasi. Demo memakai satu organisasi, 25 karyawan fiktif, tiga unit kerja, serta lokasi Sidoarjo dan Surabaya. Mutasi demo umumnya disimpan selama sesi aplikasi. Antrean absensi tersimpan di IndexedDB perangkat.

## Layar

- Admin memperlihatkan ringkasan kehadiran, tindakan dan payroll, direktori dan wizard karyawan, impor XLSX, detail karyawan, struktur organisasi, kontrak PKWT, lokasi dan geofence, jadwal mingguan, absensi dan koreksi, persetujuan cuti dan kalender tim, penggajian, komponen, laporan, dan pengaturan perusahaan.
- Aplikasi karyawan memuat beranda, absen dengan GPS dan selfie, riwayat dan koreksi, pengajuan serta saldo cuti, rincian serta PDF slip demo, profil, dan jadwal.
- Komponen bersama mencakup tabel interaktif, status, format tanggal dan rupiah, teks tersamar, kartu statistik, filter, konfirmasi, serta status gagal, kosong, dan memuat.

## Menjalankan dan menguji

```sh
cd frontend
npm install
npm run dev
npm run lint
npm run build
npm run test
```

Gunakan Admin HR untuk mencoba mutasi demo admin dan Karyawan untuk alur ponsel. Untuk menguji service worker, jalankan `npm run build` lalu `npm run preview`.

## Keputusan dan batas integrasi

- `read-excel-file` membaca spreadsheet XLSX; `@fontsource-variable/plus-jakarta-sans` menyajikan font lokal; `clsx` dan `tailwind-merge` dipakai dalam komponen tombol.
- Hasil payroll, saldo cuti, keterlambatan, serta verifikasi absensi disajikan dari fixture atau respons API. Posisi relatif terhadap radius di layar absen adalah perkiraan UI.
- Dokumen karyawan, selfie historis, dan pengungkapan data identitas memerlukan dukungan API. Foto profil demo dapat diganti dalam sesi aktif. Kalender demo hanya berisi contoh.
- [Permintaan kontrak](CONTRACT_REQUESTS.md) merinci endpoint tambahan, bentuk payload yang perlu dikonfirmasi, dan keputusan sementara.

## Verifikasi

- `npm run lint`, `npm run build`, serta 35 tes Vitest lulus.
- Chromium memverifikasi masuk sebagai admin dan karyawan, wizard tambah karyawan, rincian slip, serta lebar layar 360 px tanpa overflow horizontal.
- Pengujian PWA memverifikasi manifest, service worker, muat ulang offline dalam mode demo, antrean jam pulang di IndexedDB, dan pengiriman otomatis setelah perangkat kembali online.
- Lighthouse pada `/app` memberi skor aksesibilitas dan praktik terbaik 100. Manifest dan antrean offline diverifikasi melalui Chromium.

## Tangkapan layar

- [Dasbor admin](img/admin.png)
- [Beranda karyawan di 360 px](img/app-360.png)
