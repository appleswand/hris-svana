-- Masuk dengan email/nomor WhatsApp + kata sandi; sesi berkedaluwarsa; kunci sementara setelah gagal berulang.
ALTER TABLE users ADD COLUMN login TEXT;
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN locked_until TEXT;
CREATE UNIQUE INDEX users_login ON users(login) WHERE login IS NOT NULL;

-- Token lama (akses) tidak berkedaluwarsa; sesi dari login berkedaluwarsa.
ALTER TABLE api_tokens ADD COLUMN expires_at TEXT;
