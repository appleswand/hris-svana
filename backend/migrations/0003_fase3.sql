-- Fase 3: Tanya Vana, radar kepatuhan, kinerja, belajar, ruang bersama, aduan anonim, dompet, nirlaba.

-- Feature flag & pengaturan per perusahaan (mati bawaan).
ALTER TABLE companies ADD COLUMN wallet_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE companies ADD COLUMN nonprofit_mode INTEGER NOT NULL DEFAULT 0;
ALTER TABLE companies ADD COLUMN ewa_limit_pct INTEGER NOT NULL DEFAULT 30;
ALTER TABLE companies ADD COLUMN ewa_fee INTEGER NOT NULL DEFAULT 0;
ALTER TABLE companies ADD COLUMN donation_partners TEXT NOT NULL DEFAULT '[]';

-- Tanya Vana: riwayat per pengguna dan usulan tindakan yang menunggu persetujuan eksplisit.
CREATE TABLE assistant_messages (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  actions_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX assistant_messages_user ON assistant_messages(user_id, created_at);

CREATE TABLE assistant_actions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'usulan' CHECK (status IN ('usulan', 'disetujui')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Kinerja
CREATE TABLE review_cycles (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'perencanaan' CHECK (stage IN ('perencanaan', 'evaluasi', 'kalibrasi', 'rilis', 'analisis')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE objectives (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('perusahaan', 'unit', 'karyawan')),
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  parent_id TEXT REFERENCES objectives(id),
  created_at TEXT NOT NULL
);

CREATE TABLE key_results (
  id TEXT PRIMARY KEY,
  objective_id TEXT NOT NULL REFERENCES objectives(id),
  title TEXT NOT NULL,
  target REAL NOT NULL,
  current REAL NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE kr_checkins (
  id TEXT PRIMARY KEY,
  key_result_id TEXT NOT NULL REFERENCES key_results(id),
  value REAL NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  cycle_id TEXT NOT NULL REFERENCES review_cycles(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  reviewer_id TEXT REFERENCES employees(id),
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('diri', 'atasan', 'rekan', 'bawahan')),
  answers_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'terkirim',
  created_at TEXT NOT NULL
);
CREATE INDEX reviews_cycle ON reviews(cycle_id, employee_id);

CREATE TABLE one_on_ones (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  cycle_id TEXT NOT NULL REFERENCES review_cycles(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  note TEXT NOT NULL,
  date TEXT NOT NULL,
  author_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE calibrations (
  cycle_id TEXT NOT NULL REFERENCES review_cycles(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  performance INTEGER NOT NULL CHECK (performance BETWEEN 1 AND 3),
  potential INTEGER NOT NULL CHECK (potential BETWEEN 1 AND 3),
  final_rating TEXT,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (cycle_id, employee_id)
);

-- Belajar. Jawaban kuis tidak pernah dikirim ke karyawan.
CREATE TABLE courses (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('video', 'scorm', 'dokumen', 'kuis')),
  duration_min INTEGER NOT NULL DEFAULT 0,
  url TEXT,
  question TEXT,
  options_json TEXT NOT NULL DEFAULT '[]',
  answer TEXT,
  mandatory INTEGER NOT NULL DEFAULT 0,
  position_id TEXT REFERENCES positions(id),
  org_unit_id TEXT REFERENCES org_units(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE enrollments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  course_id TEXT NOT NULL REFERENCES courses(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'berjalan',
  recommended_reason TEXT,
  certificate_key TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (course_id, employee_id)
);

-- Ruang bersama
CREATE TABLE announcements (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE surveys (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  title TEXT NOT NULL,
  questions_json TEXT NOT NULL,
  anonymous INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

-- Survei anonim: employee_id NULL dan hanya tanggal (tanpa jam) agar respons tidak bisa dicocokkan dengan log.
CREATE TABLE survey_responses (
  id TEXT PRIMARY KEY,
  survey_id TEXT NOT NULL REFERENCES surveys(id),
  employee_id TEXT REFERENCES employees(id),
  answers_json TEXT NOT NULL,
  created_on TEXT NOT NULL
);
CREATE UNIQUE INDEX survey_once ON survey_responses(survey_id, employee_id) WHERE employee_id IS NOT NULL;

CREATE TABLE kudos (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  from_id TEXT NOT NULL REFERENCES employees(id),
  to_id TEXT NOT NULL REFERENCES employees(id),
  message TEXT NOT NULL,
  value_tag TEXT NOT NULL CHECK (value_tag IN ('B', 'E', 'R', 'K', 'A', 'H')),
  created_at TEXT NOT NULL
);

-- Aduan anonim: tidak ada kolom pelapor, IP, atau jam. Kode pelacakan hanya disimpan sebagai hash.
CREATE TABLE grievances (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  code_hash TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'diterima',
  reply TEXT,
  replied_by TEXT REFERENCES users(id),
  created_on TEXT NOT NULL
);

-- Dompet. Pencairan EWA dicatat sebagai kasbon agar lewat alur persetujuan dan dipotong di payroll.
CREATE TABLE ewa_quotes (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  amount INTEGER NOT NULL,
  fee INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE ewa_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  loan_id TEXT NOT NULL REFERENCES loans(id),
  period TEXT NOT NULL,
  amount INTEGER NOT NULL,
  fee INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE donations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  kind TEXT NOT NULL CHECK (kind IN ('zakat', 'infak', 'wakaf')),
  partner_name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  recurring INTEGER NOT NULL DEFAULT 0,
  receipt_key TEXT,
  created_at TEXT NOT NULL
);

-- Nirlaba
CREATE TABLE volunteers (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  full_name TEXT NOT NULL,
  phone_wa TEXT NOT NULL DEFAULT '',
  program TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE activity_payments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  activity_name TEXT NOT NULL,
  date TEXT NOT NULL,
  person_id TEXT NOT NULL REFERENCES volunteers(id),
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'diajukan' CHECK (status IN ('diajukan', 'dibayar', 'ditolak')),
  created_at TEXT NOT NULL
);
