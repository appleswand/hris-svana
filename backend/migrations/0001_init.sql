-- Skema Fase 1 HRIS SVANA (Cloudflare D1 / SQLite).
-- Uang disimpan sebagai INTEGER rupiah. Tanggal 'YYYY-MM-DD', waktu ISO dengan +07:00.

CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  npwp_enc TEXT,
  npwp_masked TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  payroll_cutoff_day INTEGER NOT NULL DEFAULT 25,
  jkk_rate REAL NOT NULL DEFAULT 0.0024,
  umk INTEGER,
  late_grace_minutes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE org_units (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES org_units(id),
  head_employee_id TEXT
);

CREATE TABLE positions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  org_unit_id TEXT NOT NULL REFERENCES org_units(id),
  grade TEXT
);

CREATE TABLE work_locations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  radius_m INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE employees (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_no TEXT NOT NULL,
  full_name TEXT NOT NULL,
  photo_key TEXT,
  email TEXT,
  phone_wa TEXT NOT NULL DEFAULT '',
  nik_enc TEXT,
  nik_masked TEXT NOT NULL DEFAULT '',
  npwp_enc TEXT,
  npwp_masked TEXT,
  gender TEXT NOT NULL CHECK (gender IN ('L', 'P')),
  birth_date TEXT NOT NULL,
  join_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'cuti', 'resign', 'phk')),
  employment_type TEXT NOT NULL CHECK (employment_type IN ('PKWTT', 'PKWT', 'harian', 'magang', 'relawan')),
  org_unit_id TEXT NOT NULL REFERENCES org_units(id),
  position_id TEXT NOT NULL REFERENCES positions(id),
  manager_id TEXT REFERENCES employees(id),
  work_location_id TEXT NOT NULL REFERENCES work_locations(id),
  ptkp_status TEXT NOT NULL DEFAULT 'TK/0',
  bank_name TEXT,
  bank_account_enc TEXT,
  bank_account_masked TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (company_id, employee_no)
);
CREATE INDEX employees_manager ON employees(manager_id);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT REFERENCES employees(id),
  role TEXT NOT NULL CHECK (role IN ('karyawan', 'manajer', 'admin_hr', 'owner')),
  full_name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);

CREATE TABLE contracts (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  type TEXT NOT NULL CHECK (type IN ('PKWT', 'PKWTT')),
  start_date TEXT NOT NULL,
  end_date TEXT,
  extension_no INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE shifts (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  break_minutes INTEGER NOT NULL DEFAULT 60
);

CREATE TABLE schedules (
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  date TEXT NOT NULL,
  shift_id TEXT REFERENCES shifts(id),
  is_off INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (employee_id, date)
);

CREATE TABLE attendance (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  date TEXT NOT NULL,
  shift_id TEXT REFERENCES shifts(id),
  check_in_at TEXT,
  check_out_at TEXT,
  check_in_method TEXT,
  check_in_lat REAL,
  check_in_lng REAL,
  in_geofence INTEGER,
  face_match TEXT,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  selfie_key TEXT,
  UNIQUE (employee_id, date)
);
CREATE INDEX attendance_company_date ON attendance(company_id, date);

CREATE TABLE attendance_corrections (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  attendance_id TEXT NOT NULL REFERENCES attendance(id),
  requested_by TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  check_in_at TEXT,
  check_out_at TEXT,
  status TEXT NOT NULL DEFAULT 'diajukan' CHECK (status IN ('diajukan', 'disetujui', 'ditolak')),
  decided_by TEXT REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE leave_types (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  requires_attachment INTEGER NOT NULL DEFAULT 0,
  annual_quota INTEGER,               -- NULL = tidak memotong saldo
  min_service_months INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE leave_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  leave_type_id TEXT NOT NULL REFERENCES leave_types(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days INTEGER NOT NULL,
  reason TEXT NOT NULL,
  attachment_key TEXT,
  status TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak', 'dibatalkan')),
  approver_id TEXT REFERENCES users(id),
  decided_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX leave_employee ON leave_requests(employee_id, start_date);

CREATE TABLE holidays (
  company_id TEXT NOT NULL REFERENCES companies(id),
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('libur_nasional', 'cuti_bersama')),
  PRIMARY KEY (company_id, date)
);

CREATE TABLE pay_components (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('pendapatan', 'potongan')),
  taxable INTEGER NOT NULL DEFAULT 1,
  recurring INTEGER NOT NULL DEFAULT 1,
  bpjs_base INTEGER NOT NULL DEFAULT 0,
  system INTEGER NOT NULL DEFAULT 0,  -- 1 = dihitung mesin (BPJS, PPh 21), tidak bisa diubah
  UNIQUE (company_id, code)
);

CREATE TABLE employee_pay_items (
  employee_id TEXT NOT NULL REFERENCES employees(id),
  component_id TEXT NOT NULL REFERENCES pay_components(id),
  amount INTEGER NOT NULL,
  PRIMARY KEY (employee_id, component_id)
);

CREATE TABLE payroll_runs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  period TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draf' CHECK (status IN ('draf', 'dihitung', 'ditinjau', 'dikunci', 'dibayar')),
  employee_count INTEGER NOT NULL DEFAULT 0,
  total_gross INTEGER NOT NULL DEFAULT 0,
  total_net INTEGER NOT NULL DEFAULT 0,
  total_pph21 INTEGER NOT NULL DEFAULT 0,
  total_bpjs_company INTEGER NOT NULL DEFAULT 0,
  total_bpjs_employee INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  locked_at TEXT,
  UNIQUE (company_id, period)
);

CREATE TABLE payslips (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  run_id TEXT NOT NULL REFERENCES payroll_runs(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  period TEXT NOT NULL,
  gross INTEGER NOT NULL,
  net INTEGER NOT NULL,
  pph21 INTEGER NOT NULL,
  ter_category TEXT,
  tax_gross INTEGER NOT NULL,
  pension_employee INTEGER NOT NULL,
  bpjs_json TEXT NOT NULL,
  lines_json TEXT NOT NULL,
  UNIQUE (run_id, employee_id)
);
CREATE INDEX payslips_employee ON payslips(employee_id, period);

CREATE TABLE payroll_anomalies (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  run_id TEXT NOT NULL REFERENCES payroll_runs(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  severity TEXT NOT NULL CHECK (severity IN ('info', 'peringatan', 'kritis')),
  message TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE idempotency (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  status INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- Nilai aturan yang berubah berkala. Baris dengan effective_from terbaru yang <= tanggal periode dipakai.
CREATE TABLE rule_values (
  key TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  value REAL NOT NULL,
  note TEXT,
  PRIMARY KEY (key, effective_from)
);
INSERT INTO rule_values (key, effective_from, value, note) VALUES
  ('jp_wage_cap', '2025-03-01', 10547400, 'Batas upah Jaminan Pensiun mulai Maret 2025 (BPJS Ketenagakerjaan). Tambah baris baru saat BPJS mengumumkan batas baru.'),
  ('kes_wage_cap', '2020-01-01', 12000000, 'Batas atas upah iuran BPJS Kesehatan.');
