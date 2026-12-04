# Permintaan kontrak API Fase 1

Tipe v0.1 dipertahankan. Usulan berikut ditandai dengan komentar `TODO kontrak` pada implementasi yang sudah memiliki jalur sementara. Sepakati payload dan otorisasi sebelum memakai mode API untuk fitur terkait.

| Kebutuhan | Kontrak yang diusulkan |
| --- | --- |
| Tren 30 hari | `GET /dashboard/attendance-trend` mengembalikan array `{ date, present }` berisi angka harian dari backend. |
| Jadwal | Konfirmasi payload PUT berupa `{ entries: ScheduleEntry[] }`, cakupan akses karyawan pada GET, dan endpoint perubahan atribut sif. |
| Absensi offline | Konfirmasi dukungan header `Idempotency-Key`, waktu pengambilan absensi offline, batas masa antrean, dan format respons penolakan geofence/wajah. |
| Koreksi absensi | GET absensi perlu menyertakan ID koreksi untuk endpoint persetujuan. Mode demo menggunakan ID catatan absensi sebagai pengganti. |
| Foto selfie absensi | Tambahkan akses gambar bertanda tangan, pendek masa berlakunya, khusus role yang diizinkan. |
| Persetujuan cuti | Konfirmasi payload `{ note }` untuk persetujuan dan penolakan. UI massal melakukan beberapa panggilan endpoint per pengajuan dan mempertahankan item yang gagal. |
| Form cuti | Konfirmasi multipart dengan `leave_type_id`, `start_date`, `end_date`, `reason`, dan `attachment`. |
| Impor Excel | Sepakati templat dan format kesalahan per baris. Demo memvalidasi kolom snake_case dan relasi unit, jabatan, serta lokasi pada berkas XLSX. |
| Profil perusahaan | `PATCH /company` memperbarui `name` dan `payroll_cutoff_day`. |
| Kalender libur | `GET /holidays?year=...` mengembalikan daftar `{ date, name, kind }` bersama metadata. |
| Atribut komponen gaji | `PATCH /pay-components/:id` menerima `{ taxable, recurring }`. |
| Laporan | Konfirmasi respons daftar `{ name, amount }` serta kebutuhan unduhan resmi selain CSV yang diekspor dari tabel. |
| Foto profil | `POST /employees/:id/photo` menerima gambar multipart dan mengembalikan `Employee` dengan `photo_url` terbaru. Demo menyimpan foto dalam sesi aktif. |
| Dokumen karyawan | Daftar dokumen dan tautan unduh yang dibatasi hak akses. |
| Data identitas | Endpoint yang dibatasi untuk mengungkap NIK/NPWP/rekening, jika dibutuhkan. Kontrak saat ini hanya menyediakan nilai tersamar. |
