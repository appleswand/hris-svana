import { describe, expect, it } from 'vitest'
import {
  applyJob,
  decideTasks,
  finishExit,
  getSeverance,
  readOcr,
  readRows,
  saveRow,
  signDocument,
  submitRequest,
  uploadTask,
} from './phase2'
import { createOffer, sendOffer } from './recruitment'
import { sendDocument } from './documents'
import { getWeeklyOvertime } from './overtime'
import { getTeamOverview } from './team'
import { uuid } from '../mocks/data'

const employee = uuid(101)
const fields = (values: Record<string, string>) => {
  const form = new FormData()
  Object.entries(values).forEach(([key, value]) => form.set(key, value))
  return form
}

describe('kontrak draf Fase 2', () => {
  it('membatasi data pribadi dan lowongan publik', async () => {
    const job = (await readRows('jobs', 'public'))[0]
    await saveRow('jobs', { ...job, title: 'Lowongan internal', status: 'draf' })
    expect((await readRows('jobs', 'public')).every((item) => item.status === 'terbit')).toBe(true)
    expect(await readRows('loans', 'me', uuid(125))).toEqual([])
    expect((await readRows('loans', 'me', employee))[0].principal).toBe(500000)
  })
  it('menolak seluruh pilihan massal bila ada lembur tanpa persetujuan', async () => {
    const form = fields({
      date: '2026-12-10',
      start_time: '17:00',
      end_time: '19:00',
      reason: 'Kegiatan demo',
    })
    const { id } = await submitRequest('lembur', form, employee)
    const tasks = await readRows('tasks', 'me', employee)
    const invalid = tasks.find((t) => t.request_id === id)!
    const valid = tasks.find((t) => t.request_type === 'kasbon')!
    await expect(decideTasks([valid.id, invalid.id], 'disetujui')).rejects.toThrow('persetujuan karyawan')
    expect((await readRows('tasks', 'me', employee)).find((t) => t.id === valid.id)?.status).toBe('menunggu')
    await decideTasks([invalid.id], 'ditolak')
    expect((await readRows('overtime', 'me', employee)).find((r) => r.id === id)?.status).toBe('ditolak')
  })
  it('menjalankan langkah berurutan sampai keputusan terakhir', async () => {
    const step = { order: 1, approver_kind: 'admin_hr' as const, approver_ref: null, condition: null }
    await saveRow('flows', {
      name: 'Kasbon besar',
      request_type: 'kasbon',
      active: true,
      steps: [step, { ...step, order: 2, condition: { field: 'nominal', op: '>', value: 1000000 } }],
    })
    const { id } = await submitRequest(
      'kasbon',
      fields({ principal: '1500000', reason: 'Operasional' }),
      employee,
    )
    const findPending = async () =>
      (await readRows('tasks', 'admin')).find((t) => t.request_id === id && t.status === 'menunggu')!
    await decideTasks([(await findPending()).id], 'disetujui')
    expect((await findPending()).step_order).toBe(2)
    expect((await readRows('loans', 'admin')).find((l) => l.id === id)?.status).toBe('menunggu')
    await decideTasks([(await findPending()).id], 'disetujui')
    expect((await readRows('loans', 'admin')).find((l) => l.id === id)?.status).toBe('disetujui')
  })
  it('membaca struk dan menyimpan nominal yang dikonfirmasi', async () => {
    const file = new File(['demo'], 'struk.png', { type: 'image/png' })
    const ocr = await readOcr(file)
    const form = fields({ ...ocr, amount: '80000', category: 'Operasional' })
    form.set('receipt', file)
    const { id } = await submitRequest('reimbursement', form, employee)
    expect((await readRows('claims', 'me', employee)).find((r) => r.id === id)).toMatchObject({
      amount: 80000,
      ocr: { merchant: ocr.merchant },
    })
  })
  it('membuat lamaran, offer, dan permintaan tanda tangan', async () => {
    const job = (await readRows('jobs', 'public'))[0]
    const form = fields({ full_name: 'Pelamar Demo', email: 'demo@example.test', phone_wa: '000' })
    form.set('cv', new File(['%PDF-demo'], 'cv.pdf', { type: 'application/pdf' }))
    await applyJob(job.id, form)
    const candidate = (await readRows('candidates', 'admin')).find((c) => c.full_name === 'Pelamar Demo')!
    const app = (await readRows('applications', 'admin')).find((a) => a.candidate_id === candidate.id)!
    const template = (await readRows('templates', 'admin'))[0]
    const offer = await createOffer(
      app.id,
      candidate.full_name,
      template.id,
      template.body,
      6000000,
      '2027-01-01',
    )
    await expect(sendOffer(offer.id)).rejects.toThrow('persetujuan')
    const task = (await readRows('tasks', 'admin')).find((t) => t.request_id === offer.id)!
    await decideTasks([task.id], 'disetujui')
    await sendOffer(offer.id)
    expect((await readRows('offers', 'admin')).find((o) => o.id === offer.id)?.sign_status).toBe('terkirim')
    const doc = await sendDocument(template.id, employee)
    await expect(signDocument(doc.id, uuid(120))).rejects.toThrow()
    await signDocument(doc.id, employee)
    expect((await readRows('signatures', 'me', employee)).find((r) => r.id === doc.id)?.status).toBe(
      'ditandatangani',
    )
  })
  it('menyelesaikan tugas onboarding setelah unggah', async () => {
    const task = (await readRows('onboarding', 'me', employee))[0]
    await uploadTask(task.id, new File(['%PDF-demo'], 'dokumen.pdf', { type: 'application/pdf' }))
    expect((await readRows('onboarding', 'me', employee))[0].done).toBe(true)
  })
  it('menahan offboarding sampai aset dikembalikan', async () => {
    const { id } = await submitRequest(
      'resign',
      fields({ last_day: '2026-12-31', reason: 'Pengajuan demo' }),
      employee,
    )
    const approval = (await readRows('tasks', 'admin')).find((t) => t.request_id === id)!
    await decideTasks([approval.id], 'disetujui')
    await expect(finishExit(id)).rejects.toThrow('Kembalikan')
    const asset = (await readRows('assets', 'admin'))[0]
    await saveRow('assets', { ...asset, holder_employee_id: null }, asset.id)
    await finishExit(id)
    expect((await readRows('resignations', 'me', employee))[0].status).toBe('selesai')
    expect((await getSeverance(employee)).total).toBe(1500000)
  })
  it('membatasi ringkasan tim ke bawahan manajer', async () => {
    expect((await getWeeklyOvertime('2026-11-30', employee, 'admin')).data[0].hours).toBe(2)
    const result = await getTeamOverview(uuid(102), '2026-12-04')
    expect(result.attendance.length).toBeGreaterThan(0)
    expect(result.attendance.some((r) => r.name === 'Nadia Prameswari')).toBe(false)
  })
})
