-- Penanda tugas harian (alpa otomatis, hapus selfie, cadangan) sudah jalan. Pengganti cron:
-- paket gratis Cloudflare hanya mengizinkan 5 cron per akun.
CREATE TABLE job_runs (day TEXT PRIMARY KEY, ran_at TEXT NOT NULL);
