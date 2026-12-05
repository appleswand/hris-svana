-- Jenis organisasi, proyek/program, upah variabel (komisi, honor per jam, borongan), lisensi profesi, cicilan pinjaman.

ALTER TABLE companies ADD COLUMN org_type TEXT NOT NULL DEFAULT 'umum'; -- umum, pt_cv, koperasi, yayasan, sekolah, klinik, kontraktor

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'proyek' CHECK (kind IN ('proyek', 'program', 'outlet', 'kelas')),
  monthly_budget INTEGER,              -- anggaran biaya SDM per bulan, opsional
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- Satu baris = jumlah × tarif untuk satu karyawan di satu periode, masuk slip sebagai pendapatan.
CREATE TABLE variable_pay (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  period TEXT NOT NULL,
  component_id TEXT NOT NULL REFERENCES pay_components(id),
  description TEXT NOT NULL DEFAULT '',
  quantity REAL NOT NULL,
  rate INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  project_id TEXT REFERENCES projects(id),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX variable_pay_period ON variable_pay(company_id, period);

-- STR, SIP, sertifikat, SIM, dll. Masuk radar kepatuhan bila segera/sudah habis.
CREATE TABLE credentials (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  name TEXT NOT NULL,
  number TEXT,
  expires_on TEXT,
  created_at TEXT NOT NULL
);

-- Pinjaman/kasbon dicicil beberapa bulan (koperasi, pinjaman karyawan).
ALTER TABLE loans ADD COLUMN tenor INTEGER NOT NULL DEFAULT 1;

-- Proyek/program penanggung biaya karyawan (alokasi biaya untuk analitik).
ALTER TABLE employees ADD COLUMN project_id TEXT REFERENCES projects(id);

INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system)
SELECT lower(hex(randomblob(16))), id, 'KOMISI', 'Komisi/insentif', 'pendapatan', 1, 0, 0, 0 FROM companies
WHERE id NOT IN (SELECT company_id FROM pay_components WHERE code = 'KOMISI');
INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system)
SELECT lower(hex(randomblob(16))), id, 'HONOR_JAM', 'Honor per jam', 'pendapatan', 1, 0, 0, 0 FROM companies
WHERE id NOT IN (SELECT company_id FROM pay_components WHERE code = 'HONOR_JAM');
INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system)
SELECT lower(hex(randomblob(16))), id, 'BORONGAN', 'Upah borongan', 'pendapatan', 1, 0, 0, 0 FROM companies
WHERE id NOT IN (SELECT company_id FROM pay_components WHERE code = 'BORONGAN');
INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system)
SELECT lower(hex(randomblob(16))), id, 'SIMPANAN_KOP', 'Simpanan wajib koperasi', 'potongan', 0, 1, 0, 0 FROM companies
WHERE id NOT IN (SELECT company_id FROM pay_components WHERE code = 'SIMPANAN_KOP');

-- Notifikasi keluar: push ke HP (Web Push) dan WhatsApp (gateway Fonnte, dinyalakan Pemilik).
ALTER TABLE companies ADD COLUMN wa_enabled INTEGER NOT NULL DEFAULT 0;
CREATE TABLE push_subscriptions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX push_subscriptions_user ON push_subscriptions(user_id);

-- AI (Workers AI, opsional, dinyalakan Pemilik): tanya Peraturan Perusahaan dan ringkasan laporan harian.
ALTER TABLE companies ADD COLUMN ai_enabled INTEGER NOT NULL DEFAULT 0;
CREATE TABLE policy_docs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE policy_chunks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  doc_id TEXT NOT NULL REFERENCES policy_docs(id),
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  embedding TEXT                     -- JSON vektor bge-m3 bila AI aktif saat diunggah
);
CREATE INDEX policy_chunks_company ON policy_chunks(company_id);

-- Format file transfer sesuai template bank Anda, dan kode akun untuk jurnal payroll.
ALTER TABLE companies ADD COLUMN bank_format TEXT;      -- JSON { columns, separator, header, source_account }
ALTER TABLE companies ADD COLUMN journal_accounts TEXT; -- JSON { gaji: '6101', pph21: '2103', ... }

-- Mode langganan (SaaS), mati bawaan. Instalasi sendiri = paket 'mandiri' tanpa batas dan tanpa masa berlaku.
ALTER TABLE companies ADD COLUMN plan TEXT NOT NULL DEFAULT 'mandiri' CHECK (plan IN ('mandiri', 'uji_coba', 'aktif', 'berhenti'));
ALTER TABLE companies ADD COLUMN plan_until TEXT;       -- tanggal terakhir boleh mengubah data (YYYY-MM-DD)
ALTER TABLE companies ADD COLUMN max_employees INTEGER; -- NULL = tanpa batas
CREATE TABLE signup_attempts (ip TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX idx_signup_attempts ON signup_attempts (ip, at);
