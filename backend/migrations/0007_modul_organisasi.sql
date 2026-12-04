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
