# HRIS Svana

Frontend Vite dan React untuk admin serta aplikasi karyawan.

## Menjalankan demo

Dari direktori `frontend/` gunakan Node.js 20.19 atau yang lebih baru.

```sh
npm install
npm run dev
```

Mode demo aktif secara bawaan. Pilih peran di halaman masuk. Peran Karyawan diarahkan ke `/app`. Peran Manajer, Admin HR, dan Pemilik diarahkan ke `/admin`.

Untuk integrasi API, salin `.env.example` ke `.env`, isi `VITE_API_URL`, dan ubah `VITE_USE_MOCK=false`. Masuk menggunakan token uji organisasi untuk memanggil `GET /me`. Lihat [permintaan kontrak](docs/CONTRACT_REQUESTS.md) untuk API yang masih membutuhkan kesepakatan.

```sh
npm run lint
npm run build
npm run test
npm run preview
```

Output produksi berada di `dist/`. Cloudflare Pages dapat menggunakan `frontend` sebagai direktori root, `npm run build` sebagai perintah build, dan `dist` sebagai direktori output. Gunakan build produksi dan HTTPS atau localhost untuk menguji service worker dan izin perangkat.
