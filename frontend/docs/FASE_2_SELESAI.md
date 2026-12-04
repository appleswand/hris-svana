# Fase 2 · layanan HR lengkap

Branch `fase-2-lengkap` dimulai dari commit `bff6fea` di `main`. Perubahan berada di `frontend/`. Pengujian menggunakan data fiktif dan mode mock. Implementasi API produksi mengikuti usulan kontrak draf.

## Layar

| Area | Cakupan |
| --- | --- |
| Admin · persetujuan | Editor alur berurutan, kondisi nominal, pratinjau karyawan, kotak masuk lintas jenis, keputusan massal, rekap lembur mingguan, dan peringatan dari API. |
| Admin · rekrutmen | Editor lowongan, pipeline kanban dengan alternatif pilih tahap, CV, skor dan alasan AI, override HR, catatan, interview dan surat penawaran. |
| Karier publik | Daftar lowongan terbit, detail, unggah CV PDF, konfirmasi lamaran dan tautan WhatsApp di `/karier`. |
| Admin · operasional | Template dan progres onboarding, klaim dengan foto struk dan OCR, kasbon dan cicilan, inventaris, label QR, peminjaman, pengembalian dan perawatan. |
| Admin · offboarding | Persetujuan resign, checklist, exit interview, rincian pesangon dari API serta pratinjau surat pengalaman kerja. Aset yang masih dipegang memblokir finalisasi. |
| Admin · pajak dan dokumen | Daftar ekspor Coretax, unduhan contoh bupot/A1, template surat, pengiriman dokumen dan status penanda tangan. |
| Karyawan dan manajer | Pengajuan lembur, reimbursement, kasbon, resign, checklist pribadi, unggahan onboarding, dan tanda tangan dari HP. Menu Tim menampilkan kehadiran, kalender cuti dan tugas persetujuan bawahan. |

Area baru memakai komponen Fase 1 untuk tabel, filter, input, judul halaman, status, dan penanganan data. Komponen `ApprovalTimeline` menampilkan urutan persetujuan dan riwayat status. Pustaka tambahan `qrcode.react` menghasilkan kode QR yang dapat dipindai tanpa mengirim kode aset ke layanan eksternal.

## Menjalankan

```sh
cd frontend
npm install
npm run dev
```

Pilih Admin HR untuk mencoba modul admin. Pilih Karyawan untuk layanan mandiri. Pilih Manajer lalu buka **Tim saya** untuk aplikasi tim. Halaman karier dapat dibuka langsung di `/karier`.

## Verifikasi

- Lint, build produksi, dan 59 tes Vitest lulus. Cakupan mencakup layar, API demo, alur bersyarat, validasi massal lembur, pengembalian aset dan tanda tangan.
- Chromium menguji lamaran publik dengan CV PDF, pengajuan kasbon, aplikasi tim pada lebar 360 px, override skor oleh HR, serta kotak masuk admin.
- Pemeriksaan regresi PWA meliputi manifest, service worker, pemuatan offline, antrean absensi, dan sinkronisasi setelah online. Lighthouse pada `/app` memberi nilai 100 untuk aksesibilitas dan praktik terbaik. Build masih memberi peringatan ukuran bundel utama.

## Kontrak dan asumsi

Tipe draf berada di `src/types/draft/`. Daftar endpoint, model tambahan, status, payload, dan kebutuhan otorisasi tercatat di [CONTRACT_REQUESTS.md](CONTRACT_REQUESTS.md).

- Mutasi demo disimpan selama sesi halaman. Nominal lembur mingguan, hasil OCR, pesangon, nilai buku dan cicilan menggunakan respons contoh. Artefak pajak sintetis berupa CSV.
- Pengiriman ke penyedia tanda tangan dan verifikasi identitas produksi memerlukan API backend. Demo merekam pilihan pengguna, merender surat contoh, dan memperbarui status.
- Nomor WhatsApp rekrutmen menggunakan `VITE_RECRUITMENT_WA`. Jika kosong, WhatsApp membuka pemilih penerima.

## Tangkapan layar

[Karier publik](img/fase-2-karier.png) · [Pengajuan karyawan](img/fase-2-pengajuan.png) · [Kotak masuk admin](img/fase-2-persetujuan.png)
