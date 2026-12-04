import type { ID, Money, ISODate, ISODateTime } from '..'

export interface Source {
  label: string
  link: string
}
export interface AssistantMessage {
  id: ID
  role: 'user' | 'assistant'
  content: string
  sources: Source[]
  proposed_actions: { id: ID; label: string; kind: string; summary: string }[]
  created_at: ISODateTime
}
export interface ComplianceItem {
  id: ID
  category: 'kontrak' | 'lembur' | 'upah' | 'bpjs' | 'pajak' | 'data_pribadi'
  severity: 'info' | 'peringatan' | 'kritis'
  title: string
  detail: string
  affected_count: number
  link: string
  due_date: ISODate | null
}
export const stages = ['perencanaan', 'evaluasi', 'kalibrasi', 'rilis', 'analisis'] as const
export interface ReviewCycle {
  id: ID
  name: string
  stage: (typeof stages)[number]
  start_date: ISODate
  end_date: ISODate
}
export interface Objective {
  id: ID
  owner_kind: 'perusahaan' | 'unit' | 'karyawan'
  owner_id: ID
  title: string
  parent_id: ID | null
  progress: number
  // source & weight: KONTRAK P1 (KPI otomatis dari laporan harian/absensi, progres berbobot)
  key_results: { id: ID; title: string; target: number; current: number; unit: string; source?: KrSource; weight?: number }[]
}
export interface Review {
  id: ID
  cycle_id: ID
  employee_id: ID
  reviewer_id: ID
  kind: 'diri' | 'atasan' | 'rekan' | 'bawahan'
  answers: { question: string; score: number | null; comment: string }[]
  status: string
}
export interface EvidenceSummary {
  employee_id: ID
  cycle_id: ID
  highlights: string[]
  sources: Source[]
}
export interface CalibrationEntry {
  employee_id: ID
  performance: 1 | 2 | 3
  potential: 1 | 2 | 3
  final_rating: string | null
}
export interface Course {
  id: ID
  title: string
  kind: 'video' | 'scorm' | 'dokumen' | 'kuis'
  duration_min: number
  competency_ids: ID[]
}
export interface Enrollment {
  id: ID
  course_id: ID
  employee_id: ID
  progress: number
  status: string
  certificate_url: string | null
  recommended_reason: string | null
}
export interface Announcement {
  id: ID
  title: string
  body: string
  created_at: ISODateTime
}
export interface Survey {
  id: ID
  title: string
  questions: string[]
  anonymous: boolean
}
export interface SurveyResult {
  survey_id: ID
  response_rate: number
  enps: number | null
  by_question: { question: string; average: number | null }[]
}
export interface Kudos {
  id: ID
  from_id: ID
  to_id: ID
  message: string
  value_tag: string
}
export interface Grievance {
  id: ID
  category: string
  message: string
  status: string
  reply: string | null
}
export interface Wallet {
  ewa_available: Money
  ewa_limit_pct: number
  coop_savings: Money
  coop_loan_balance: Money
}
export interface EwaRequest {
  id: ID
  amount: Money
  fee: Money
  status: string
}
export interface Donation {
  id: ID
  kind: 'zakat' | 'infak' | 'wakaf'
  partner_name: string
  amount: Money
  recurring: boolean
  receipt_url: string | null
}
export interface Volunteer {
  id: ID
  full_name: string
  phone_wa: string
  program: string
  active: boolean
}
export interface ActivityPay {
  id: ID
  activity_name: string
  date: ISODate
  person_id: ID
  amount: Money
  status: string
}

// TODO kontrak: proyeksi dan metadata pendukung layar.
export interface OneOnOne {
  id: ID
  employee_id: ID
  cycle_id: ID
  note: string
  date: ISODate
}
export interface PerformanceData {
  cycles: ReviewCycle[]
  objectives: Objective[]
  reviews: Review[]
  notes: OneOnOne[]
  evidence: EvidenceSummary[]
  calibration: CalibrationEntry[]
}
export interface LearningMaterial {
  url: string | null
  question: string | null
  options: string[]
}
export interface FeatureFlags {
  wallet_enabled: boolean
  nonprofit_mode: boolean
}
export interface EwaQuote {
  id: ID
  amount: Money
  fee: Money
  expires_at: ISODateTime
}
export interface DonorReport {
  period: string
  program: string
  volunteers: number
  activities: number
  honor_total: Money
}

export type KrSource = 'manual' | 'laporan' | 'kehadiran' | 'tepat_waktu'
export const krSources: Record<KrSource, string> = {
  manual: 'Diisi manual', laporan: 'Dari laporan harian (divalidasi atasan)', kehadiran: 'Otomatis: % kehadiran', tepat_waktu: 'Otomatis: % tepat waktu',
}
export interface DailyReport {
  id: ID; employee_id: ID; employee_name: string | null; date: string; activities: string; obstacles: string | null
  metrics: Record<ID, number>; approved: Record<ID, number> | null; attachment_url: string | null
  status: 'diajukan' | 'disetujui' | 'dikoreksi' | 'ditolak'; review_note: string | null; reviewed_at: string | null
}
export interface ReportableKr { key_result_id: ID; title: string; unit: string; target: number; objective_title: string }
