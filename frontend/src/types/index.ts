export type ID = string;          // uuid
export type Money = number;       // rupiah, bilangan bulat
export type ISODate = string;     // '2026-12-04'
export type ISODateTime = string; // '2026-12-04T08:05:00+07:00'
export type Role = 'karyawan' | 'manajer' | 'admin_hr' | 'owner';

export interface Company { id: ID; name: string; npwp_masked: string; logo_url: string | null; timezone: 'Asia/Jakarta'; payroll_cutoff_day: number;
  deduct_unpaid?: boolean; face_liveness?: boolean; org_type?: OrgType; wa_enabled?: boolean; ai_enabled?: boolean;
  bank_format?: BankFormat | null; journal_accounts?: Record<string, string>;
  plan?: 'mandiri' | 'uji_coba' | 'aktif' | 'berhenti'; plan_until?: string | null; max_employees?: number | null; } // pilihan Pemilik, KONTRAK P0/modul
/** Format file transfer gaji sesuai template unggah massal bank. */
export interface BankFormat { columns: string[]; separator: ',' | ';' | '|' | 'tab'; header: boolean; source_account: string }
export type OrgType = 'umum' | 'pt_cv' | 'koperasi' | 'yayasan' | 'sekolah' | 'klinik' | 'kontraktor'
export interface Me { user_id: ID; employee_id: ID | null; full_name: string; role: Role; company: Company;
  login?: string | null; must_change_password?: number | boolean; } // login & must_change_password: KONTRAK akun (backend 0005)
export interface OrgUnit { id: ID; name: string; parent_id: ID | null; head_employee_id: ID | null; }
export interface Position { id: ID; name: string; org_unit_id: ID; grade: string | null; }
export interface WorkLocation { id: ID; name: string; address: string; lat: number; lng: number; radius_m: number; }

export interface Employee {
  id: ID; employee_no: string; full_name: string; photo_url: string | null;
  email: string | null; phone_wa: string;
  nik_masked: string; npwp_masked: string | null;
  gender: 'L' | 'P'; birth_date: ISODate; join_date: ISODate;
  status: 'aktif' | 'cuti' | 'resign' | 'phk';
  employment_type: 'PKWTT' | 'PKWT' | 'harian' | 'magang' | 'relawan';
  org_unit_id: ID; position_id: ID; manager_id: ID | null; work_location_id: ID;
  ptkp_status: string; // 'TK/0', 'K/1', dst.
  bank_name: string | null; bank_account_masked: string | null;
}

export interface Contract {
  id: ID; employee_id: ID; type: 'PKWT' | 'PKWTT';
  start_date: ISODate; end_date: ISODate | null; extension_no: number;
  days_to_end: number | null; warning: string | null; // pesan dari backend, mis. batas perpanjangan
}

export interface Shift { id: ID; name: string; start_time: string; end_time: string; break_minutes: number; }
export interface ScheduleEntry { employee_id: ID; date: ISODate; shift_id: ID | null; is_off: boolean; }

export interface AttendanceRecord {
  id: ID; employee_id: ID; date: ISODate; shift_id: ID | null;
  check_in_at: ISODateTime | null; check_out_at: ISODateTime | null;
  check_in_method: 'gps_selfie' | 'kiosk' | 'manual' | null;
  check_in_lat: number | null; check_in_lng: number | null;
  in_geofence: boolean | null; face_match: 'lulus' | 'gagal' | 'belum' | null;
  late_minutes: number;
  status: 'hadir' | 'terlambat' | 'alpa' | 'cuti' | 'izin' | 'sakit' | 'libur';
  correction_status: 'diajukan' | 'disetujui' | 'ditolak' | null;
  // Tanda untuk ditinjau admin (offline, akurasi, lokasi pulang, otomatis) dan cek wajah hidup. KONTRAK P0 (migrasi 0006).
  flags?: string[]; gps_accuracy?: number | null; received_at?: string | null; liveness?: boolean | null; reviewed?: boolean;
}

export interface LeaveType { id: ID; name: string; requires_attachment: boolean; paid?: boolean; annual_quota?: number | null; } // paid: KONTRAK P0
export interface LeaveBalance { employee_id: ID; leave_type_id: ID; year: number; entitled: number; used: number; remaining: number; }
export interface LeaveRequest {
  id: ID; employee_id: ID; leave_type_id: ID; start_date: ISODate; end_date: ISODate;
  days: number; reason: string; attachment_url: string | null;
  status: 'menunggu' | 'disetujui' | 'ditolak' | 'dibatalkan';
  approver_id: ID | null; decided_at: ISODateTime | null; note: string | null;
}

export interface PayComponent { id: ID; name: string; kind: 'pendapatan' | 'potongan'; taxable: boolean; recurring: boolean;
  system?: boolean; } // system: dihitung mesin (BPJS, PPh 21), KONTRAK_FASE_1
export interface PayrollRun {
  id: ID; period: string; // '2026-12'
  status: 'draf' | 'dihitung' | 'ditinjau' | 'dikunci' | 'dibayar';
  employee_count: number; total_gross: Money; total_net: Money; total_pph21: Money;
  total_bpjs_company: Money; total_bpjs_employee: Money; anomalies_count: number;
  created_at: ISODateTime; locked_at: ISODateTime | null;
  // KONTRAK P0: THR dan pemisahan tugas (yang menghitung tidak boleh mengunci).
  include_thr?: boolean; calculated_by?: ID | null; calculated_by_name?: string | null; locked_by?: ID | null;
}
export interface PayrollAnomaly { id: ID; run_id: ID; employee_id: ID; severity: 'info' | 'peringatan' | 'kritis'; message: string; resolved: boolean; }
export interface PayslipLine { component_id: ID; name: string; kind: 'pendapatan' | 'potongan'; amount: Money; explanation: string; }
export interface Payslip {
  id: ID; run_id: ID; employee_id: ID; period: string;
  gross: Money; net: Money; pph21: Money; ter_category: 'A' | 'B' | 'C' | null;
  lines: PayslipLine[]; pdf_url: string | null;
}

export interface DashboardSummary {
  headcount: number; present_today: number; late_today: number; on_leave_today: number;
  pending_approvals: number; contracts_expiring_60d: number;
  current_payroll: PayrollRun | null;
}
export interface Notification { id: ID; title: string; body: string; link: string | null; read: boolean; created_at: ISODateTime; }

export interface List<T> {
  data: T[];
  meta: { page: number; per_page: number; total: number };
}
export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string | string[]> };
}
