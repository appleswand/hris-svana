import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { uuid } from '../mocks/data'
import { getCompliance } from './compliance'
import { getMessages, sendMessage, approveAssistantAction, readAssistantStream } from './assistant'
import { getNotifications } from './notifications'
import {
  getPerformance,
  saveCycle,
  checkInKr,
  saveMeeting,
  submitReview,
  saveCalibration,
} from './performance'
import { getLearning, getMaterial, enroll, completeCourse } from './learning'
import {
  announce,
  createSurvey,
  respondSurvey,
  getSurveyResult,
  giveKudos,
  submitGrievance,
  lookupGrievance,
  getGrievances,
  replyGrievance,
  getEngagement,
} from './engagement'
import { getFeatures } from './features'
import { getWallet, quoteEwa, confirmEwa, donate } from './wallet'
import { getNonprofit, saveVolunteer, addActivityPay } from './nonprofit'
import type { AssistantMessage } from '../types/draft/phase3'
const employee = uuid(101)
beforeEach(() => localStorage.setItem('hris_token', 'demo:admin_hr'))
afterEach(() => vi.unstubAllEnvs())
describe('Tanya Vana', () => {
  it('menunggu persetujuan eksplisit dan menangani klik ulang', async () => {
    const before = (await getNotifications()).meta.total
    const chunks: string[] = []
    const reply = await sendMessage(
      'Kontrak bulan depan?',
      (m) => chunks.push(m.content),
      new AbortController().signal,
    )
    expect(chunks.length).toBeGreaterThan(1)
    expect(reply.sources.length).toBeGreaterThan(0)
    expect((await getMessages()).at(-1)?.content).toBe(reply.content)
    expect((await getNotifications()).meta.total).toBe(before)
    const action = reply.proposed_actions[0]
    await approveAssistantAction(action.id)
    await approveAssistantAction(action.id)
    expect((await getNotifications()).meta.total).toBe(before + 1)
    localStorage.setItem('hris_token', 'demo:karyawan')
    expect(await getMessages()).toEqual([])
    await expect(approveAssistantAction(action.id)).rejects.toThrow()
  })
  it('membaca SSE lintas batas byte dan frame CRLF', async () => {
    const final: AssistantMessage = {
      id: 'demo',
      role: 'assistant',
      content: 'Jawaban é',
      sources: [],
      proposed_actions: [],
      created_at: new Date().toISOString(),
    }
    const bytes = new TextEncoder().encode(
      'event: delta\r\ndata: {"text":"Jawaban é"}\r\n\r\nevent: done\ndata: ' +
        JSON.stringify(final) +
        '\n\n',
    )
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(Uint8Array.of(b))
        c.close()
      },
    })
    const updates = vi.fn()
    expect(await readAssistantStream(stream, updates)).toEqual(final)
    expect(updates).toHaveBeenCalledTimes(2)
    await expect(
      readAssistantStream(
        new ReadableStream({
          start(c) {
            c.close()
          },
        }),
        updates,
      ),
    ).rejects.toThrow('belum lengkap')
  })
})
it('membaca temuan dan memperbarui kinerja dalam siklus yang dipilih', async () => {
  expect((await getCompliance()).every((r) => r.link.startsWith('/admin/'))).toBe(true)
  const data = await getPerformance(),
    cycle = data.cycles[0],
    objective = data.objectives[0]
  await checkInKr(objective.id, objective.key_results[0].id, 7)
  await saveMeeting({ employee_id: employee, cycle_id: cycle.id, date: '2026-12-04', note: 'Diskusi demo' })
  await submitReview({
    employee_id: employee,
    reviewer_id: uuid(103),
    cycle_id: cycle.id,
    kind: 'atasan',
    answers: [{ question: 'Kolaborasi', score: 4, comment: 'Baik' }],
  })
  await saveCalibration(cycle.id, { ...data.calibration[0], potential: 3 })
  const updated = await getPerformance(cycle.id)
  expect(updated.objectives[0].key_results[0].current).toBe(7)
  expect(updated.calibration[0].potential).toBe(3)
  expect(updated.reviews[0].status).toBe('terkirim')
  const next = await saveCycle({ ...cycle, name: 'Siklus baru' })
  expect((await getPerformance(next.id)).calibration).toEqual([])
  await expect(saveCycle({ ...cycle, end_date: '2020-01-01' })).rejects.toThrow()
})
it('menyajikan materi, menguji jawaban, lalu menerbitkan sertifikat', async () => {
  const catalog = await getLearning(employee)
  expect(catalog.courses.map((c) => c.kind)).toEqual(['video', 'scorm', 'dokumen', 'kuis'])
  const course = catalog.courses[3],
    material = await getMaterial(course.id)
  const entry = await enroll(course.id, employee)
  expect((await enroll(course.id, employee)).id).toBe(entry.id)
  await expect(completeCourse(entry.id, material.options[1])).rejects.toThrow()
  expect((await completeCourse(entry.id, material.options[0])).certificate_url).toBeTruthy()
  expect((await getLearning(uuid(120))).enrollments).toEqual([])
})
it('menerima survei dan apresiasi serta menjaga aduan tanpa identitas', async () => {
  await announce('Pengumuman uji', 'Isi pengumuman')
  await createSurvey('Survei uji', ['Bagaimana kerja tim?'], true)
  const survey = (await getEngagement()).surveys[0]
  await respondSurvey(survey.id, [8], true)
  expect((await getSurveyResult(survey.id))?.enps).toBe(40)
  await giveKudos(employee, uuid(104), 'Terima kasih', 'B')
  expect((await getEngagement()).kudos[0].value_tag).toBe('B')
  const { id } = await submitGrievance('Fasilitas', 'Lampu perlu diganti')
  await replyGrievance(id, 'Sudah diteruskan')
  expect(await lookupGrievance(id)).toMatchObject({ status: 'ditanggapi', reply: 'Sudah diteruskan' })
  expect(Object.keys((await getGrievances())[0]).sort()).toEqual([
    'category',
    'id',
    'message',
    'reply',
    'status',
  ])
})
it('menutup fitur opsional secara bawaan dan mengikat biaya EWA ke satu konfirmasi', async () => {
  vi.stubEnv('VITE_WALLET_ENABLED', 'false')
  vi.stubEnv('VITE_NONPROFIT_MODE', 'false')
  expect(await getFeatures()).toEqual({ wallet_enabled: false, nonprofit_mode: false })
  await expect(getWallet(employee)).rejects.toThrow()
  await expect(getNonprofit()).rejects.toThrow()
  vi.stubEnv('VITE_WALLET_ENABLED', 'true')
  const quote = await quoteEwa(employee, 100000)
  expect(quote.fee).toBe(2500)
  expect((await getWallet(employee)).requests).toHaveLength(0)
  await expect(confirmEwa(uuid(102), quote.id)).rejects.toThrow()
  expect((await confirmEwa(employee, quote.id)).fee).toBe(quote.fee)
  await expect(confirmEwa(employee, quote.id)).rejects.toThrow()
  await donate(employee, { amount: 10000, kind: 'infak', partner_name: 'Mitra Sosial Demo', recurring: true })
  expect((await getWallet(employee)).donations[0].receipt_url).toBeTruthy()
  expect((await getWallet(uuid(102))).donations).toHaveLength(0)
})
it('mengelola relawan, honor dan ringkasan donatur dalam mode nirlaba', async () => {
  vi.stubEnv('VITE_NONPROFIT_MODE', 'true')
  const p = await saveVolunteer({
    full_name: 'Relawan Demo',
    phone_wa: '000',
    active: true,
    program: 'Kelas warga',
  })
  await addActivityPay({ person_id: p.id, activity_name: 'Kegiatan uji', date: '2026-12-04', amount: 100000 })
  const data = await getNonprofit()
  expect(data.payments[0].person_id).toBe(p.id)
  expect(data.reports[0].honor_total).toBe(150000)
})
