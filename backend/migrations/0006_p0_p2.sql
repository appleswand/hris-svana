-- Absensi lebih ketat, payroll lengkap, persetujuan kedua, laporan harian dan KPI otomatis.

-- Absensi: jam diterima mesin, akurasi GPS, tanda untuk ditinjau, lokasi pulang, cek wajah hidup.
ALTER TABLE attendance ADD COLUMN received_at TEXT;
ALTER TABLE attendance ADD COLUMN gps_accuracy REAL;
ALTER TABLE attendance ADD COLUMN flags TEXT NOT NULL DEFAULT '';   -- dipisah koma: offline, akurasi_rendah, pulang_luar_radius, ...
ALTER TABLE attendance ADD COLUMN check_out_lat REAL;
ALTER TABLE attendance ADD COLUMN check_out_lng REAL;
ALTER TABLE attendance ADD COLUMN liveness INTEGER;                 -- 1 = lulus cek wajah hidup di HP, NULL = tidak dicek
ALTER TABLE attendance ADD COLUMN reviewed_by TEXT REFERENCES users(id);

-- Cuti tanpa upah, potongan tidak hadir, cek wajah hidup: pilihan per perusahaan.
ALTER TABLE leave_types ADD COLUMN paid INTEGER NOT NULL DEFAULT 1;
ALTER TABLE companies ADD COLUMN deduct_unpaid INTEGER NOT NULL DEFAULT 0;
ALTER TABLE companies ADD COLUMN face_liveness INTEGER NOT NULL DEFAULT 0;

-- Payroll: THR, siapa menghitung dan siapa mengunci (harus orang berbeda).
ALTER TABLE payroll_runs ADD COLUMN include_thr INTEGER NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN calculated_by TEXT REFERENCES users(id);
ALTER TABLE payroll_runs ADD COLUMN locked_by TEXT REFERENCES users(id);
ALTER TABLE employees ADD COLUMN bank_changed_at TEXT;
ALTER TABLE employees ADD COLUMN pay_changed_at TEXT;

-- KPI: sumber angka dan bobot tiap target.
ALTER TABLE key_results ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'; -- manual, laporan, kehadiran, tepat_waktu
ALTER TABLE key_results ADD COLUMN weight REAL NOT NULL DEFAULT 1;

CREATE TABLE daily_reports (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  date TEXT NOT NULL,
  activities TEXT NOT NULL,
  obstacles TEXT,
  metrics_json TEXT NOT NULL DEFAULT '{}',   -- { key_result_id: angka } diisi karyawan
  approved_json TEXT,                        -- angka setelah divalidasi atasan
  attachment_key TEXT,
  status TEXT NOT NULL DEFAULT 'diajukan' CHECK (status IN ('diajukan', 'disetujui', 'dikoreksi', 'ditolak')),
  reviewer_id TEXT REFERENCES users(id),
  review_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (employee_id, date)
);
CREATE INDEX daily_reports_company_date ON daily_reports(company_id, date);

-- Batas upah Jaminan Pensiun mulai Maret 2026 (BPJS Ketenagakerjaan, menunggu Keputusan Direksi; perbarui bila berbeda).
INSERT OR IGNORE INTO rule_values (key, effective_from, value, note) VALUES
  ('jp_wage_cap', '2026-03-01', 11086300, 'Batas upah Jaminan Pensiun mulai Maret 2026. Periksa pengumuman resmi BPJS Ketenagakerjaan.');

-- Komponen mesin baru untuk perusahaan yang sudah ada.
INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system)
SELECT lower(hex(randomblob(16))), id, 'LEMBUR', 'Upah lembur', 'pendapatan', 1, 0, 0, 1 FROM companies
WHERE id NOT IN (SELECT company_id FROM pay_components WHERE code = 'LEMBUR');
INSERT INTO pay_components (id, company_id, code, name, kind, taxable, recurring, bpjs_base, system)
SELECT lower(hex(randomblob(16))), id, 'THR', 'Tunjangan Hari Raya (THR)', 'pendapatan', 1, 0, 0, 1 FROM companies
WHERE id NOT IN (SELECT company_id FROM pay_components WHERE code = 'THR');
UPDATE leave_types SET paid = 0 WHERE lower(name) LIKE '%tanpa upah%' OR lower(name) LIKE '%tanpa gaji%';
