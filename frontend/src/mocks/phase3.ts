import { uuid } from './data'
import type {
  Course,
  ComplianceItem,
  PerformanceData,
  Announcement,
  Survey,
  SurveyResult,
  Kudos,
  Grievance,
  Enrollment,
  Wallet,
  EwaRequest,
  Donation,
  EwaQuote,
  Volunteer,
  ActivityPay,
  DonorReport,
} from '../types/draft/phase3'
export const radar: ComplianceItem[] = [
  {
    id: uuid(3010),
    category: 'kontrak',
    severity: 'peringatan',
    title: 'Kontrak mendekati akhir masa kerja',
    detail: 'Tinjau kontrak yang akan berakhir dalam 60 hari.',
    affected_count: 2,
    link: '/admin/kontrak',
    due_date: '2026-12-31',
  },
  {
    id: uuid(3011),
    category: 'lembur',
    severity: 'kritis',
    title: 'Persetujuan lembur perlu diperiksa',
    detail: 'Periksa persetujuan karyawan sebelum memproses rekap.',
    affected_count: 1,
    link: '/admin/lembur',
    due_date: '2026-12-10',
  },
  {
    id: uuid(3012),
    category: 'pajak',
    severity: 'info',
    title: 'Berkas periode tersedia',
    detail: 'Periksa ekspor bulanan yang disediakan organisasi.',
    affected_count: 25,
    link: '/admin/pajak',
    due_date: null,
  },
]
const cycle = uuid(3020),
  person = uuid(101)
export const performance: PerformanceData = {
  cycles: [
    {
      id: cycle,
      name: 'Evaluasi semester II 2026',
      stage: 'evaluasi',
      start_date: '2026-07-01',
      end_date: '2026-12-31',
    },
  ],
  objectives: ['Memperluas jangkauan program', 'Mendampingi unit lapangan', 'Mengadakan kelas warga'].map(
    (title, i) => ({
      id: uuid(3030 + i),
      title,
      owner_kind: (['perusahaan', 'unit', 'karyawan'] as const)[i],
      owner_id: [uuid(1), uuid(11), person][i],
      parent_id: i ? uuid(3029 + i) : null,
      progress: [60, 50, 40][i],
      key_results: [
        {
          id: uuid(3040 + i),
          title: 'Kegiatan terlaksana',
          target: 10,
          current: [6, 5, 4][i],
          unit: 'kegiatan',
          source: (i === 2 ? 'laporan' : 'manual') as 'laporan' | 'manual',
          weight: 1,
        },
      ],
    }),
  ),
  reviews: [],
  notes: [],
  evidence: [
    {
      employee_id: person,
      cycle_id: cycle,
      highlights: ['Empat kelas warga tercatat dalam check-in program.'],
      sources: [{ label: 'Check-in OKR', link: '#okr' }],
    },
  ],
  calibration: [
    { employee_id: person, performance: 2, potential: 2, final_rating: null },
    { employee_id: uuid(104), performance: 2, potential: 3, final_rating: null },
  ],
}
export const courses: Course[] = [
  'Orientasi program sosial',
  'Simulasi layanan warga',
  'Panduan kegiatan lapangan',
  'Kuis pengenalan program',
].map((title, i) => ({
  id: uuid(3050 + i),
  title,
  kind: (['video', 'scorm', 'dokumen', 'kuis'] as const)[i],
  duration_min: [3, 5, 4, 2][i],
  competency_ids: [uuid(3059)],
}))
export const enrollments: Enrollment[] = []
export const announcements: Announcement[] = [
  {
    id: uuid(3060),
    title: 'Pertemuan program Desember',
    body: 'Tim program akan berbagi hasil kegiatan dan rencana pendampingan berikutnya.',
    created_at: '2026-12-04T08:00:00+07:00',
  },
]
export const surveys: Survey[] = [
  {
    id: uuid(3061),
    title: 'Suara tim Desember',
    questions: ['Seberapa besar kemungkinan Anda merekomendasikan organisasi ini sebagai tempat bekerja?'],
    anonymous: true,
  },
]
export const surveyResults: SurveyResult[] = [
  {
    survey_id: uuid(3061),
    response_rate: 72,
    enps: 35,
    by_question: [{ question: surveys[0].questions[0], average: 8 }],
  },
]
export const kudos: Kudos[] = []
export const grievances: Grievance[] = []
export const wallet: Wallet = {
  ewa_available: 1500000,
  ewa_limit_pct: 30,
  coop_savings: 3250000,
  coop_loan_balance: 500000,
}
export const accounts = new Map<
  string,
  { wallet: Wallet; requests: EwaRequest[]; donations: Donation[]; quotes: EwaQuote[] }
>()
export const volunteers: Volunteer[] = [
  { id: uuid(3070), full_name: 'Arum Sekarjati', phone_wa: '', program: 'Kelas warga', active: true },
]
export const activityPayments: ActivityPay[] = [
  {
    id: uuid(3071),
    activity_name: 'Pendampingan kelas warga',
    date: '2026-12-03',
    person_id: uuid(3070),
    amount: 150000,
    status: 'dibayar',
  },
]
export const donorReports: DonorReport[] = [
  { period: '2026-12', program: 'Kelas warga', volunteers: 1, activities: 1, honor_total: 150000 },
]

export const assistantReminders = new Map<string, import('../types').Notification[]>()
