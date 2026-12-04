-- Fase 2: alur persetujuan, lembur, klaim, kasbon, resign/offboarding, onboarding, aset, rekrutmen, dokumen.

CREATE TABLE approval_flows (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('cuti', 'lembur', 'reimbursement', 'kasbon', 'offer', 'resign')),
  steps_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- Rangkaian langkah yang dibekukan saat pengajuan dibuat; tugas berikutnya dibuat setelah langkah sebelumnya disetujui.
CREATE TABLE approval_chains (
  request_type TEXT NOT NULL,
  request_id TEXT NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id),
  requester_id TEXT REFERENCES employees(id),
  summary TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  steps_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak')),
  PRIMARY KEY (request_type, request_id)
);

CREATE TABLE approval_tasks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  request_type TEXT NOT NULL,
  request_id TEXT NOT NULL,
  requester_id TEXT REFERENCES employees(id),
  summary TEXT NOT NULL,
  step_order INTEGER NOT NULL,
  approver_kind TEXT NOT NULL CHECK (approver_kind IN ('atasan_langsung', 'jabatan', 'orang', 'admin_hr')),
  approver_ref TEXT,               -- karyawan (atasan/orang) atau jabatan; NULL untuk admin_hr
  status TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak')),
  due_at TEXT,
  decided_by TEXT REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX approval_tasks_request ON approval_tasks(request_type, request_id);

CREATE TABLE overtime_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  reason TEXT NOT NULL,
  employee_consent INTEGER NOT NULL DEFAULT 0,
  limit_warning TEXT,
  status TEXT NOT NULL DEFAULT 'menunggu',
  created_at TEXT NOT NULL
);
CREATE INDEX overtime_employee_date ON overtime_requests(employee_id, date);

CREATE TABLE claims (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  merchant TEXT,
  receipt_date TEXT,
  receipt_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'menunggu',
  payroll_run_id TEXT REFERENCES payroll_runs(id),  -- dicadangkan saat payroll dihitung
  paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE loans (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  kind TEXT NOT NULL DEFAULT 'kasbon' CHECK (kind IN ('kasbon', 'pinjaman')),
  principal INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'menunggu',
  created_at TEXT NOT NULL
);

CREATE TABLE loan_installments (
  loan_id TEXT NOT NULL REFERENCES loans(id),
  period TEXT NOT NULL,
  amount INTEGER NOT NULL,
  payroll_run_id TEXT REFERENCES payroll_runs(id),
  paid INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (loan_id, period)
);

CREATE TABLE resignations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  submitted_at TEXT NOT NULL,
  last_day TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak', 'selesai'))
);

CREATE TABLE checklist_tasks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  list TEXT NOT NULL CHECK (list IN ('onboarding', 'offboarding')),
  title TEXT NOT NULL,
  owner TEXT,                      -- onboarding: karyawan / atasan / admin_hr / it
  kind TEXT,                       -- offboarding: aset / serah_terima / akses / dokumen
  due_date TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Catatan bebas: notes (kandidat), maintenance (aset), exits (exit interview), uploads (dokumen onboarding).
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  collection TEXT NOT NULL CHECK (collection IN ('notes', 'maintenance', 'exits', 'uploads')),
  parent_id TEXT NOT NULL,
  text TEXT NOT NULL,
  date TEXT NOT NULL,
  file_key TEXT,
  created_by TEXT REFERENCES users(id)
);

-- templates = surat; checklists = template tugas onboarding.
CREATE TABLE templates (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  collection TEXT NOT NULL CHECK (collection IN ('templates', 'checklists')),
  title TEXT NOT NULL,
  body TEXT NOT NULL
);

CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  serial_no TEXT NOT NULL DEFAULT '',
  purchase_date TEXT NOT NULL,
  purchase_value INTEGER NOT NULL DEFAULT 0,
  useful_life_months INTEGER NOT NULL DEFAULT 48,
  condition TEXT NOT NULL DEFAULT 'baik',
  holder_employee_id TEXT REFERENCES employees(id),
  UNIQUE (company_id, code)
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  title TEXT NOT NULL,
  org_unit_id TEXT NOT NULL REFERENCES org_units(id),
  location_id TEXT NOT NULL REFERENCES work_locations(id),
  employment_type TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draf' CHECK (status IN ('draf', 'terbit', 'tutup')),
  channels_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE candidates (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  full_name TEXT NOT NULL,
  phone_wa TEXT NOT NULL,
  email TEXT NOT NULL,
  cv_key TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE applications (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  job_id TEXT NOT NULL REFERENCES jobs(id),
  candidate_id TEXT NOT NULL REFERENCES candidates(id),
  stage TEXT NOT NULL DEFAULT 'baru' CHECK (stage IN ('baru', 'screening', 'interview', 'tes', 'offer', 'diterima', 'ditolak')),
  ai_score REAL,
  ai_reasons_json TEXT NOT NULL DEFAULT '[]',
  hr_override INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE interviews (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  application_id TEXT NOT NULL REFERENCES applications(id),
  scheduled_at TEXT NOT NULL,
  interviewer_ids_json TEXT NOT NULL DEFAULT '[]',
  mode TEXT NOT NULL CHECK (mode IN ('online', 'tatap_muka')),
  link TEXT,
  feedback TEXT
);

CREATE TABLE offers (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  application_id TEXT NOT NULL REFERENCES applications(id),
  template_id TEXT REFERENCES templates(id),
  salary INTEGER NOT NULL,
  start_date TEXT NOT NULL,
  document_key TEXT NOT NULL,
  sign_status TEXT NOT NULL DEFAULT 'belum' CHECK (sign_status IN ('belum', 'terkirim', 'ditandatangani', 'ditolak')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE signature_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  template_id TEXT REFERENCES templates(id),
  document_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'terkirim' CHECK (status IN ('terkirim', 'ditandatangani', 'dibatalkan')),
  created_at TEXT NOT NULL
);

CREATE TABLE signature_signers (
  request_id TEXT NOT NULL REFERENCES signature_requests(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  status TEXT NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'ditandatangani')),
  signed_at TEXT,
  evidence TEXT,                   -- IP dan perangkat saat menandatangani
  PRIMARY KEY (request_id, employee_id)
);

-- Komponen penggantian biaya untuk perusahaan yang sudah disiapkan sebelum Fase 2.
INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system)
SELECT lower(hex(randomblob(16))), id, 'REIMBURSE', 'Penggantian biaya (reimbursement)', 'pendapatan', 0, 0, 0, 1 FROM companies
WHERE id NOT IN (SELECT company_id FROM pay_components WHERE code = 'REIMBURSE');
UPDATE pay_components SET system = 1 WHERE code = 'POT_KASBON';
