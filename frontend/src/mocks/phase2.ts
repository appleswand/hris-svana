import type { DraftCollections, SeveranceResult } from '../types/draft'
import { uuid } from './data'

export const employee = uuid(101)
const request = { employee_id: employee, status: 'menunggu' as const }
export const fixtures: { [K in keyof DraftCollections]: DraftCollections[K][] } = {
  flows: [
    {
      id: uuid(1010),
      name: 'Lembur operasional',
      request_type: 'lembur',
      active: true,
      steps: [{ order: 1, approver_kind: 'atasan_langsung', approver_ref: null, condition: null }],
    },
  ],
  tasks: [
    {
      id: uuid(1011),
      request_type: 'lembur',
      request_id: uuid(1012),
      requester_id: employee,
      summary: 'Persiapan kegiatan yayasan',
      step_order: 1,
      status: 'menunggu',
      due_at: null,
    },
  ],
  overtime: [
    {
      ...request,
      id: uuid(1012),
      date: '2026-12-04',
      start_time: '17:00',
      end_time: '19:00',
      hours: 2,
      reason: 'Persiapan kegiatan yayasan',
      employee_consent: true,
      limit_warning: 'Periksa jadwal sebelum menyetujui lembur.',
    },
  ],
  jobs: [
    {
      id: uuid(1020),
      title: 'Koordinator Program Sosial',
      org_unit_id: uuid(11),
      location_id: uuid(31),
      employment_type: 'PKWT',
      description: 'Koordinasikan kegiatan lapangan dan pendampingan relawan di Sidoarjo.',
      status: 'terbit',
      channels: ['Karier', 'WhatsApp'],
      apply_url: '/karier/' + uuid(1020),
    },
  ],
  candidates: [
    {
      id: uuid(1021),
      full_name: 'Laras Sekarjati',
      phone_wa: '',
      email: 'laras@example.test',
      cv_url: '/contoh-cv.txt',
      source: 'Karier',
    },
  ],
  applications: [
    {
      id: uuid(1022),
      job_id: uuid(1020),
      candidate_id: uuid(1021),
      stage: 'screening',
      ai_score: 80,
      ai_reasons: ['Pengalaman koordinasi program tercantum pada CV demo.'],
      hr_override: false,
    },
  ],
  interviews: [],
  offers: [],
  onboarding: [
    {
      id: uuid(1030),
      employee_id: employee,
      title: 'Unggah dokumen pengenalan',
      owner: 'karyawan',
      due_date: '2026-12-10',
      done: false,
    },
  ],
  claims: [{
    id: uuid(1090), employee_id: uuid(104), category: 'Transportasi', amount: 75000,
    receipt_url: '/contoh-struk.png', ocr: {merchant:'Transportasi Demo',date:'2026-12-03',amount:75000},status:'menunggu'
  }],
  loans: [
    {
      ...request,
      id: uuid(1040),
      kind: 'kasbon',
      principal: 500000,
      installments: [
        { period: '2026-12', amount: 250000, paid: false },
        { period: '2027-01', amount: 250000, paid: false },
      ],
    },
  ],
  assets: [
    {
      id: uuid(1050),
      code: 'SV-LT-001',
      name: 'Laptop operasional',
      category: 'Komputer',
      serial_no: 'DEMO-001',
      purchase_date: '2025-01-10',
      purchase_value: 8000000,
      book_value: 6000000,
      condition: 'Baik',
      holder_employee_id: employee,
    },
  ],
  resignations: [],
  offboarding: [],
  notes: [],
  maintenance: [],
  exits: [],
  uploads: [],
  taxes: ['bupot_bulanan', 'a1_tahunan'].map((kind, index) => ({
    id: uuid(1060 + index),
    period: '2026-12',
    kind: kind as 'bupot_bulanan' | 'a1_tahunan',
    status: 'tersedia',
    file_url: '/contoh-' + kind + '.csv',
    employee_count: 25,
  })),
  signatures: [
    {
      id: uuid(1070),
      document_url: '/contoh-surat.txt',
      signers: [{ employee_id: employee, status: 'menunggu' }],
      status: 'terkirim',
    },
  ],
  templates: [
    {
      id: uuid(1080),
      title: 'Surat penawaran',
      body: 'Kami mengundang Anda bergabung dalam tim program yayasan.',
    },
  ],
  checklists: [
    { id: uuid(1081), title: 'Orientasi karyawan', body: 'Kenali tim dan serahkan dokumen orientasi.' },
  ],
}
export const severance: Omit<SeveranceResult, 'employee_id'> = {
  reason_code: 'DEMO',
  years_of_service: 2,
  total: 1500000,
  legal_basis: 'Contoh respons backend untuk demonstrasi.',
  lines: [
    {
      name: 'Hak akhir masa kerja',
      amount: 1500000,
      explanation: 'Nilai contoh yang telah ditetapkan pada fixture.',
    },
  ],
}

// TODO kontrak: urutan tahap disalin saat pengajuan dibuat.
export const nextSteps = new Map<string, number[]>()

export function openDemoApproval(
  type: import('../types/draft').RequestType,
  requestId: string,
  requester: string,
  summary: string,
  amount = 0,
) {
  const flow = fixtures.flows.find((f) => f.active && f.request_type === type)
  const orders = flow
    ? flow.steps.filter((s) => !s.condition || amount > s.condition.value).map((s) => s.order)
    : [1]
  const [first = 1, ...remaining] = orders
  nextSteps.set(requestId, remaining)
  fixtures.tasks.unshift({
    id: crypto.randomUUID(),
    request_type: type,
    request_id: requestId,
    requester_id: requester,
    summary,
    step_order: first,
    status: 'menunggu',
    due_at: null,
  })
}
openDemoApproval('kasbon', uuid(1040), employee, 'Kasbon operasional', 500000)

openDemoApproval('reimbursement', uuid(1090), uuid(104), 'Transportasi kegiatan lapangan', 75000)
