# HRIS SVANA di Android dan iPhone

Ada dua cara. **Cara 1 sudah bisa dipakai sekarang**, tanpa biaya dan tanpa toko aplikasi.

## Cara 1: pasang dari browser (aplikasi web/PWA)

Sudah berjalan di Android dan iPhone. Hasilnya ikon di layar HP, terbuka layar penuh, bisa memakai kamera dan GPS, dan absen tetap tersimpan saat sinyal hilang.

**Android (Chrome):**
1. Buka alamat HRIS di Chrome dan masuk.
2. Buka **Profil**, lalu ketuk **Pasang aplikasi**. Bila tombol itu tidak muncul, buka menu titik tiga dan pilih **Instal aplikasi** atau **Tambahkan ke layar utama**.

**iPhone (Safari, bukan Chrome):**
1. Buka alamat HRIS di **Safari** dan masuk.
2. Ketuk tombol **Bagikan** (kotak dengan panah ke atas), lalu pilih **Tambah ke Layar Utama**.
3. Saat pertama kali absen, izinkan akses **Kamera** dan **Lokasi**.

Pembaruan aplikasi berjalan otomatis setiap kali SVANA atau Anda memasang versi baru.

## Cara 2: masuk Google Play dan App Store

Ini tidak wajib. Manfaatnya: lebih mudah ditemukan karyawan dan terlihat lebih resmi. Isi aplikasinya sama dengan Cara 1.

| | Google Play (Android) | App Store (iPhone) |
| --- | --- | --- |
| Akun developer | Akun Google Play Console atas nama PT Sava Vana Nawa, sekali bayar | Apple Developer Program atas nama perusahaan, bayar per tahun. Perlu nomor D-U-N-S perusahaan. |
| Alat | Paket Android dibuat dari alamat HRIS dengan **PWABuilder** (pwabuilder.com) atau **Bubblewrap**. Tidak perlu menulis kode. | Proyek Xcode dibuat dari PWABuilder, lalu di-build di Mac dengan **Xcode**. |
| Risiko | Kecil. Aplikasi web yang memenuhi syarat biasa diterima. | **Bisa ditolak.** Apple sering menolak aplikasi yang hanya membungkus situs web (pedoman 4.2). Perlu fitur khas aplikasi, misalnya notifikasi. |
| Perkiraan waktu | 1–3 hari termasuk peninjauan | 1–2 minggu, bisa lebih bila ditolak |

### Langkah Google Play (bisa dibantu SVANA)
1. Daftar Google Play Console dengan akun perusahaan.
2. Buka pwabuilder.com dan masukkan alamat HRIS. Pilih **Package for stores**, lalu **Android**.
3. Simpan **kunci tanda tangan (signing key)** yang dibuat PWABuilder di tempat aman. Kunci ini tidak bisa diganti.
4. Salin file `assetlinks.json` dari PWABuilder ke `frontend/public/.well-known/assetlinks.json`, lalu terbitkan ulang tampilan. File ini membuat aplikasi terbuka tanpa bilah alamat browser.
5. Unggah file `.aab` ke Play Console, isi deskripsi, kebijakan privasi (`docs/legal/KEBIJAKAN_PRIVASI.md`), dan tangkapan layar, lalu kirim untuk ditinjau.

### Catatan untuk pembeli template
Setiap pembeli memakai alamat HRIS sendiri. Karena itu setiap pembeli juga membutuhkan paket aplikasi toko sendiri, di akun developer milik pembeli. Untuk kebanyakan UMKM dan yayasan, **Cara 1 sudah cukup**.
