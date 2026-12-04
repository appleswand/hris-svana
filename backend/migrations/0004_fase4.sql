-- Fase 4: multi-entitas, analitik, simulasi biaya, aturan field per peran, audit, privasi, SSO, branding, kunci API, webhook.

-- Entitas hukum (PT/yayasan) dalam satu organisasi. Entitas utama memakai ID perusahaan.
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  npwp_enc TEXT,
  npwp_masked TEXT NOT NULL DEFAULT '',
  parent_entity_id TEXT REFERENCES entities(id),
  created_at TEXT NOT NULL
);
INSERT INTO entities (id, company_id, name, npwp_enc, npwp_masked, created_at)
  SELECT id, id, name, npwp_enc, npwp_masked, created_at FROM companies;

ALTER TABLE employees ADD COLUMN entity_id TEXT REFERENCES entities(id);
UPDATE employees SET entity_id = company_id WHERE entity_id IS NULL;
CREATE INDEX employees_entity ON employees(entity_id);

-- Simulasi biaya: pratinjau (saved = 0) dan yang disimpan.
CREATE TABLE simulations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  inputs_json TEXT NOT NULL,
  result_json TEXT NOT NULL,
  saved INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

-- Aturan tampil field per peran sistem (sembunyi/tersamar/lihat/ubah).
CREATE TABLE role_field_rules (
  company_id TEXT NOT NULL REFERENCES companies(id),
  role TEXT NOT NULL,
  entity TEXT NOT NULL,
  field TEXT NOT NULL,
  access TEXT NOT NULL CHECK (access IN ('sembunyi', 'tersamar', 'lihat', 'ubah')),
  PRIMARY KEY (company_id, role, entity, field)
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  at TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  org_entity_id TEXT,
  ip TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL
);
CREATE INDEX audit_logs_company_at ON audit_logs(company_id, at);

-- Pusat privasi (UU 27/2022 PDP)
CREATE TABLE privacy_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  kind TEXT NOT NULL CHECK (kind IN ('akses', 'koreksi', 'hapus', 'tarik_persetujuan')),
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'diajukan',
  due_date TEXT NOT NULL,
  handled_by TEXT REFERENCES users(id),
  handled_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE consents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  purpose TEXT NOT NULL,
  granted INTEGER NOT NULL,
  at TEXT NOT NULL
);

CREATE TABLE retention_rules (
  company_id TEXT NOT NULL REFERENCES companies(id),
  data_category TEXT NOT NULL,
  keep_years INTEGER NOT NULL,
  PRIMARY KEY (company_id, data_category)
);

CREATE TABLE data_incidents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  detected_at TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'tercatat',
  description TEXT NOT NULL DEFAULT '',
  notified_at TEXT,
  created_by TEXT REFERENCES users(id)
);

-- Pengaturan bebas per organisasi (sso, branding) dalam JSON.
CREATE TABLE settings (
  company_id TEXT NOT NULL REFERENCES companies(id),
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  PRIMARY KEY (company_id, key)
);

-- Kunci API untuk sistem lain: hanya hash yang disimpan, hanya baca, dibatasi scope.
CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);

CREATE TABLE webhooks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_enc TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  last_status TEXT,
  created_at TEXT NOT NULL
);
