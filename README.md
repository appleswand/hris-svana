# HRIS SVANA

Aplikasi HR untuk UMKM, yayasan, dan lembaga sosial di Indonesia. Isinya mencakup absen GPS + selfie, cuti, lembur, penggajian (PPh 21, BPJS), dan layanan karyawan. Aplikasi berjalan di akun Cloudflare milik organisasi pemakai.

© 2026 PT Sava Vana Nawa. Bukan perangkat lunak sumber terbuka; lihat `docs/LISENSI.md`.

## Isi repo

| Folder | Isi |
| --- | --- |
| `backend/` | Mesin: Cloudflare Workers + D1 + R2, TypeScript tanpa dependensi runtime. Kontrak API ada di `backend/docs/`. |
| `frontend/` | Tampilan: React + Vite, PWA. Aturan kerja ada di `frontend/AGENTS.md`. |
| `docs/` | Dokumen produk dan penjualan. |

## Dokumen

- [Daftar fitur apa adanya](docs/FITUR.md)
- [Panduan pasang](docs/PANDUAN_PASANG.md)
- [Mulai pakai](docs/MULAI_PAKAI.md)
- [Lisensi (draf)](docs/LISENSI.md) dan [draf legal](docs/legal/)
- [Daftar periksa siap jual](docs/CHECKLIST_SIAP_JUAL.md)

## Pengembangan

```
cd backend && npm install && npm test        # mesin, memakai D1 tiruan di memori
cd frontend && npm ci && npm run dev         # tampilan dengan data contoh (VITE_USE_MOCK=true)
```

GitHub Actions menjalankan tes keduanya pada setiap pull request.
