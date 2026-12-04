import type {
  Entity,
  Metrics,
  Simulation,
  Integration,
  RoleDef,
  AuditLog,
  DataSubjectRequest,
  ConsentRecord,
  RetentionRule,
  DataIncident,
  Branding,
  ApiKey,
  Webhook,
  SsoSettings,
  AttritionRisk,
} from '../types/draft/enterprise'
import { employees } from './data'
export const entities: Entity[] = [
  {
    id: 'pusat',
    name: 'Svana Nusantara',
    npwp_masked: '01********01',
    parent_entity_id: null,
    headcount: 3200,
  },
  {
    id: 'mitra',
    name: 'Svana Mitra',
    npwp_masked: '02********02',
    parent_entity_id: 'pusat',
    headcount: 1800,
  },
]
export const metrics: Record<string, Metrics> = {
  pusat: {
    headcount: 3200,
    payroll_total: 19200000000,
    turnover_rate: 3.2,
    compliance_critical: 2,
  },
  mitra: {
    headcount: 1800,
    payroll_total: 9000000000,
    turnover_rate: 2.1,
    compliance_critical: 1,
  },
  all: {
    headcount: 5000,
    payroll_total: 28200000000,
    turnover_rate: 2.8,
    compliance_critical: 3,
  },
}
export const risks: Record<string, AttritionRisk[]> = {
  pusat: [
    {
      employee_id: 'demo-1',
      org_unit_id: 'Operasional',
      risk: 'tinggi',
      factors: [
        { label: 'Perubahan beban kerja', weight: 0.65 },
        { label: 'Mobilitas internal', weight: 0.35 },
      ],
    },
  ],
  mitra: [
    {
      employee_id: 'demo-2',
      org_unit_id: 'Layanan',
      risk: 'rendah',
      factors: [{ label: 'Masa kerja', weight: 0.2 }],
    },
  ],
}
export const simulations: Simulation[] = []
export function simulate(
  name: string,
  inputs: Simulation['inputs'],
): Simulation {
  const scope = inputs[0].scope
  // Canned outputs from three example model runs.
  const projected = {
    kenaikan_umk: { pusat: 19800000000, mitra: 9250000000, all: 29050000000 },
    tambah_karyawan: {
      pusat: 19400000000,
      mitra: 9100000000,
      all: 28500000000,
    },
    kenaikan_gaji: { pusat: 20200000000, mitra: 9500000000, all: 29700000000 },
  }[inputs[0].kind]
  const lines = entities
    .filter((e) => scope === 'all' || e.id === scope)
    .map((e) => ({
      name: e.name,
      before: metrics[e.id].payroll_total,
      after: projected[e.id === 'pusat' ? 'pusat' : 'mitra'],
    }))
  return {
    id: crypto.randomUUID(),
    name,
    inputs,
    result: {
      monthly_cost_before: metrics[scope].payroll_total,
      monthly_cost_after: scope === 'all' ? projected.all : lines[0].after,
      by_entity: lines,
      by_unit: [{ name: 'Operasional', before: 420000000, after: 435000000 }],
      notes: ['Hasil contoh tetap dari API mock.'],
    },
  }
}
export const integrations: Integration[] = (
  [
    'bank',
    'akuntansi',
    'pajak',
    'bpjs',
    'rekrutmen',
    'komunikasi',
    'sso',
  ] as const
).map((category, i) => ({
  id: category,
  category,
  provider: [
    'Bank Mandiri',
    'Accurate',
    'Coretax',
    'BPJS',
    'JobStreet',
    'Slack',
    'Google Workspace',
  ][i],
  status: i === 1 ? 'error' : i === 0 ? 'tersambung' : 'putus',
  last_sync_at: i < 2 ? '2026-12-04T08:00:00+07:00' : null,
  error_message: i === 1 ? 'Otorisasi kedaluwarsa' : null,
}))
export const permissions = [
  'employees.read',
  'employees.write',
  'payroll.read',
  'audit.read',
]
export const roles: RoleDef[] = [
  'admin_hr',
  'owner',
  'manajer',
  'karyawan',
].map((id, i) => ({
  id,
  name: id,
  is_system: true,
  permissions: i === 0 ? [...permissions] : ['employees.read'],
  field_rules: [
    {
      entity: 'employee',
      field: 'email',
      access: i < 2 ? 'lihat' : 'tersamar',
    },
  ],
}))
export const audit: (AuditLog & { organization_id: string })[] = Array.from(
  { length: 5000 },
  (_, i) => ({
    id: String(i + 1),
    at: '2026-12-' + String(1 + (i % 4)).padStart(2, '0') + 'T09:30:00+07:00',
    actor_id: 'u' + (i % 3),
    actor_name: ['Dina', 'Bima', 'Maya'][i % 3],
    action: i % 2 ? 'ubah' : 'lihat',
    entity: 'employee',
    entity_id: 'emp-' + (i + 1),
    organization_id: i % 2 ? 'mitra' : 'pusat',
    ip: '192.0.2.' + (1 + (i % 200)),
    summary: 'Profil karyawan ' + (i + 1),
  }),
)
export const requests: DataSubjectRequest[] = []
export const consents: ConsentRecord[] = [
  {
    employee_id: employees[0].id,
    purpose: 'Komunikasi internal',
    granted: true,
    at: '2026-12-01T08:00:00+07:00',
  },
]
export const retention: RetentionRule[] = [
  { data_category: 'Berkas lamaran', keep_years: 2 },
]
export const incidents: DataIncident[] = []
export const sso: SsoSettings = { providers: [], two_step_roles: ['admin_hr'] }
export const branding: Branding = {
  logo_url: '/icon-192.png',
  primary_color: '#2159a2',
  custom_domain: 'hr.svana.example',
  email_sender_name: 'Svana HR',
}
export const keys: ApiKey[] = []
export const hooks: Webhook[] = []
