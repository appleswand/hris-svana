import type { ID, Money, ISODate, ISODateTime } from '..'

export interface Entity {
  id: ID
  name: string
  npwp_masked: string
  parent_entity_id: ID | null
  headcount: number
}
export interface Metrics {
  headcount: number
  payroll_total: Money
  turnover_rate: number
  compliance_critical: number
}
export interface ConsolidatedSummary {
  entities: (Metrics & { entity_id: ID })[]
  totals: Metrics
}
export interface AttritionRisk {
  employee_id: ID
  org_unit_id: ID
  org_unit_name?: string // dari backend Fase 4
  risk: 'rendah' | 'sedang' | 'tinggi'
  factors: { label: string; weight: number }[]
}
export interface Simulation {
  id: ID
  name: string
  inputs: {
    kind: 'kenaikan_umk' | 'tambah_karyawan' | 'kenaikan_gaji'
    value: number
    scope: string
  }[]
  result: {
    monthly_cost_before: Money
    monthly_cost_after: Money
    by_entity: CostLine[]
    by_unit: CostLine[]
    notes: string[]
  }
}
export interface CostLine {
  name: string
  before: Money
  after: Money
}
export interface Integration {
  id: ID
  provider: string
  category:
    'bank' | 'akuntansi' | 'pajak' | 'bpjs' | 'rekrutmen' | 'komunikasi' | 'sso'
  status: 'tersambung' | 'putus' | 'error'
  last_sync_at: ISODateTime | null
  error_message: string | null
}
export interface RoleDef {
  id: ID
  name: string
  is_system: boolean
  permissions: string[]
  field_rules: {
    entity: string
    field: string
    access: 'sembunyi' | 'tersamar' | 'lihat' | 'ubah'
  }[]
}
export interface AuditLog {
  id: ID
  at: ISODateTime
  actor_id: ID
  actor_name: string
  action: string
  entity: string
  entity_id: ID
  ip: string
  summary: string
}
export interface DataSubjectRequest {
  id: ID
  employee_id: ID
  // TODO kontrak: uraian koreksi yang diajukan karyawan.
  detail?: string
  kind: 'akses' | 'koreksi' | 'hapus' | 'tarik_persetujuan'
  status: string
  due_date: ISODate
  handled_by: ID | null
}
export interface ConsentRecord {
  employee_id: ID
  purpose: string
  granted: boolean
  at: ISODateTime
}
export interface RetentionRule {
  data_category: string
  keep_years: number
}
export interface DataIncident {
  id: ID
  detected_at: ISODateTime
  severity: string
  status: string
  notified_at: ISODateTime | null
}
export interface Branding {
  logo_url: string
  primary_color: string
  custom_domain: string
  email_sender_name: string
}
export interface ApiKey {
  id: ID
  name: string
  prefix: string
  scopes: string[]
  created_at: ISODateTime
  last_used_at: ISODateTime | null
}
export interface Webhook {
  id: ID
  url: string
  events: string[]
  active: boolean
  last_status: string | null
}
export interface SsoSettings {
  providers: string[]
  two_step_roles: string[]
}
