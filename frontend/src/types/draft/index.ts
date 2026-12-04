import type { ID, Money, ISODate, ISODateTime, Employee } from '..'

export type RequestType = 'cuti' | 'lembur' | 'reimbursement' | 'kasbon' | 'offer' | 'resign'
export type Status = 'menunggu' | 'disetujui' | 'ditolak'
export interface ApprovalStep {
  order: number
  approver_kind: 'atasan_langsung' | 'jabatan' | 'orang' | 'admin_hr'
  approver_ref: ID | null
  condition: { field: string; op: string; value: number } | null
}
export interface ApprovalFlow {
  id: ID
  name: string
  request_type: RequestType
  steps: ApprovalStep[]
  active: boolean
}
export interface ApprovalTask {
  id: ID
  request_type: RequestType
  request_id: ID
  requester_id: ID
  summary: string
  step_order: number
  status: Status
  due_at: ISODateTime | null
}
export interface OvertimeRequest {
  id: ID
  employee_id: ID
  date: ISODate
  start_time: string
  end_time: string
  hours: number
  reason: string
  employee_consent: boolean
  limit_warning: string | null
  status: Status
}
export interface JobPosting {
  id: ID
  title: string
  org_unit_id: ID
  location_id: ID
  employment_type: Employee['employment_type']
  description: string
  status: 'draf' | 'terbit' | 'tutup'
  channels: string[]
  apply_url: string
}
export interface Candidate {
  id: ID
  full_name: string
  phone_wa: string
  email: string
  cv_url: string
  source: string
}
export interface Application {
  id: ID
  job_id: ID
  candidate_id: ID
  stage: 'baru' | 'screening' | 'interview' | 'tes' | 'offer' | 'diterima' | 'ditolak'
  ai_score: number | null
  ai_reasons: string[]
  hr_override: boolean
}
export interface Interview {
  id: ID
  application_id: ID
  scheduled_at: ISODateTime
  interviewer_ids: ID[]
  mode: 'online' | 'tatap_muka'
  link: string | null
  feedback: string | null
}
export interface Offer {
  id: ID
  application_id: ID
  salary: Money
  start_date: ISODate
  document_url: string
  sign_status: 'belum' | 'terkirim' | 'ditandatangani' | 'ditolak'
}
export interface OnboardingTask {
  id: ID
  employee_id: ID
  title: string
  owner: 'karyawan' | 'atasan' | 'admin_hr' | 'it'
  due_date: ISODate
  done: boolean
}
export interface ReimbursementClaim {
  id: ID
  employee_id: ID
  category: string
  amount: Money
  receipt_url: string
  ocr: { merchant: string; date: ISODate; amount: Money } | null
  status: Status
}
export interface Loan {
  id: ID
  employee_id: ID
  kind: 'kasbon' | 'pinjaman'
  principal: Money
  installments: { period: string; amount: Money; paid: boolean }[]
  status: Status
}
export interface Asset {
  id: ID
  code: string
  name: string
  category: string
  serial_no: string
  purchase_date: ISODate
  purchase_value: Money
  book_value: Money
  condition: string
  holder_employee_id: ID | null
}
export interface Resignation {
  id: ID
  employee_id: ID
  submitted_at: ISODateTime
  last_day: ISODate
  reason: string
  status: Status | 'selesai'
}
export interface OffboardingTask {
  id: ID
  employee_id: ID
  title: string
  kind: 'aset' | 'serah_terima' | 'akses' | 'dokumen'
  done: boolean
}
export interface SeveranceResult {
  employee_id: ID
  reason_code: string
  years_of_service: number
  lines: { name: string; amount: Money; explanation: string }[]
  total: Money
  legal_basis: string
}
export interface TaxExport {
  id: ID
  period: string
  kind: 'bupot_bulanan' | 'a1_tahunan'
  status: string
  file_url: string | null
  employee_count: number
}
export interface SignatureRequest {
  id: ID
  document_url: string
  signers: { employee_id: ID; status: string }[]
  status: string
}

// TODO kontrak: model pendukung untuk tampilan dan tindakan Fase 2.
export interface Note {
  id: ID
  parent_id: ID
  text: string
  date: ISODate
}
export interface Template {
  id: ID
  title: string
  body: string
}
export interface DraftCollections {
  flows: ApprovalFlow
  tasks: ApprovalTask
  overtime: OvertimeRequest
  jobs: JobPosting
  candidates: Candidate
  applications: Application
  interviews: Interview
  offers: Offer
  onboarding: OnboardingTask
  claims: ReimbursementClaim
  loans: Loan
  assets: Asset
  resignations: Resignation
  offboarding: OffboardingTask
  taxes: TaxExport
  signatures: SignatureRequest
  notes: Note
  maintenance: Note
  exits: Note
  templates: Template
  checklists: Template
  uploads: Note
}
export interface WeeklyOvertime {
  employee_id: ID
  week_start: ISODate
  hours: number
} // TODO kontrak
