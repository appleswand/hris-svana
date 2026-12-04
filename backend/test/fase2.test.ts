// Uji alur Fase 2 lewat Worker: persetujuan bertingkat, lembur, klaim & kasbon masuk payroll, rekrutmen, dokumen, offboarding.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { addDays, jakartaDate } from '../src/rules/time.ts'
import { client, formOf, testEnv, type Data } from './helpers.ts'

const env = testEnv()
const call = client(worker, env)
const pdf = () => new File([new TextEncoder().encode('%PDF-1.4\n%contoh\n')], 'cv.pdf', { type: 'application/pdf' })
const photo = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'struk.jpg', { type: 'image/jpeg' })

test('alur Fase 2', async (t) => {
  const today = jakartaDate()
  const id: Record<string, string> = {}
  const token: Record<string, string> = {}

  await t.test('penyiapan: pemilik, Admin HR, manajer, karyawan', async () => {
    token.owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Yayasan Sava Vana Nawa', owner_name: 'Pemilik' } })).data.token
    const o = { token: token.owner }
    id.unit = (await call('POST', '/org-units', { ...o, json: { name: 'Layanan' } })).data.id
    id.posManager = (await call('POST', '/positions', { ...o, json: { name: 'Manajer', org_unit_id: id.unit } })).data.id
    id.posStaff = (await call('POST', '/positions', { ...o, json: { name: 'Staf', org_unit_id: id.unit } })).data.id
    id.location = (await call('POST', '/locations', { ...o, json: { name: 'Kantor', lat: -7.45, lng: 112.7, radius_m: 100 } })).data.id
    const base = { gender: 'L', birth_date: '1990-01-01', join_date: '2022-01-10', employment_type: 'PKWTT', org_unit_id: id.unit, work_location_id: id.location, ptkp_status: 'TK/0' }
    id.andi = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'A1', full_name: 'Andi', position_id: id.posManager } })).data.id
    id.budi = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'B1', full_name: 'Budi', position_id: id.posStaff, manager_id: id.andi, nik: '3515010101900002', bank_name: 'BSI', bank_account: '5550001111' } })).data.id
    id.sari = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'S1', full_name: 'Sari', gender: 'P', position_id: id.posStaff } })).data.id
    token.andi = (await call('POST', '/users', { ...o, json: { role: 'manajer', employee_id: id.andi } })).data.token
    token.budi = (await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: id.budi } })).data.token
    token.sari = (await call('POST', '/users', { ...o, json: { role: 'admin_hr', employee_id: id.sari } })).data.token
    assert.ok(token.andi && token.budi && token.sari)
  })

  await t.test('alur bertingkat dengan kondisi nominal', async () => {
    const bad = await call('POST', '/draft/flows', { token: token.sari, json: { name: 'Salah', request_type: 'reimbursement', steps: [{ approver_kind: 'orang', approver_ref: null, condition: null }] } })
    assert.equal(bad.status, 422)
    const flow = await call('POST', '/draft/flows', { token: token.sari, json: {
      name: 'Reimbursement', request_type: 'reimbursement', active: true,
      steps: [{ approver_kind: 'atasan_langsung', approver_ref: null, condition: null }, { approver_kind: 'admin_hr', approver_ref: null, condition: { field: 'nominal', op: '>', value: 1_000_000 } }],
    } })
    assert.equal(flow.status, 201)
    assert.equal(flow.data.steps.length, 2)
    assert.equal((await call('GET', '/draft/flows', { token: token.budi })).status, 403)
  })

  await t.test('lembur: batas UU, persetujuan karyawan, rekap mingguan', async () => {
    const date = addDays(today, 1)
    const first = await call('POST', '/draft/overtime', { token: token.budi, form: formOf({ date, start_time: '18:00', end_time: '21:00', reason: 'Laporan donatur', employee_consent: 'true' }) })
    assert.equal(first.status, 201)
    assert.equal(first.data.hours, 3)
    const tooMuch = await call('POST', '/draft/overtime', { token: token.budi, form: formOf({ date, start_time: '21:00', end_time: '23:00', reason: 'Tambahan', employee_consent: 'true' }) })
    assert.equal(tooMuch.data.error.code, 'melewati_batas_lembur')
    const noConsent = await call('POST', '/draft/overtime', { token: token.budi, form: formOf({ date: addDays(today, 2), start_time: '17:00', end_time: '18:00', reason: 'Rapat', employee_consent: 'false' }) })
    assert.equal(noConsent.status, 201)

    const inbox = (await call('GET', '/draft/tasks?scope=team', { token: token.andi })).data.data
    const tOk = inbox.find((x: Data) => x.request_id === first.data.id)
    const tNo = inbox.find((x: Data) => x.request_id === noConsent.data.id)
    const mixed = await call('POST', '/draft/tasks/decide', { token: token.andi, json: { ids: [tOk.id, tNo.id], status: 'disetujui' } })
    assert.equal(mixed.data.error.code, 'butuh_persetujuan_karyawan')
    assert.equal((await call('GET', '/draft/overtime?scope=me', { token: token.budi })).data.data.find((o: Data) => o.id === first.data.id).status, 'menunggu') // tidak ada yang berubah
    assert.equal((await call('POST', '/draft/tasks/decide', { token: token.budi, json: { ids: [tOk.id], status: 'disetujui' } })).status, 403)
    assert.deepEqual((await call('POST', '/draft/tasks/decide', { token: token.andi, json: { ids: [tOk.id], status: 'disetujui' } })).data, { decided: 1 })
    const mine = (await call('GET', '/draft/overtime?scope=me', { token: token.budi })).data.data
    assert.equal(mine.find((o: Data) => o.id === first.data.id).status, 'disetujui')
    const weekly = (await call('GET', `/draft/overtime/weekly?scope=admin&from=${date}`, { token: token.sari })).data.data
    assert.equal(weekly[0].employee_id, id.budi)
    assert.ok(weekly[0].hours >= 3)
  })

  await t.test('reimbursement bertingkat dan kasbon', async () => {
    assert.deepEqual(Object.keys((await call('POST', '/draft/claims/ocr', { token: token.budi, form: formOf({ receipt: photo() }) })).data).sort(), ['amount', 'date', 'merchant', 'ocr_available'])
    const big = await call('POST', '/draft/claims', { token: token.budi, form: formOf({ category: 'Transportasi', merchant: 'Travel', date: today, amount: '1500000', receipt: photo() }) })
    const small = await call('POST', '/draft/claims', { token: token.budi, form: formOf({ category: 'Konsumsi', merchant: 'Warung', date: today, amount: '50000', receipt: photo() }) })
    assert.equal(big.status, 201)
    const step1 = (await call('GET', '/draft/tasks?scope=team', { token: token.andi })).data.data.filter((x: Data) => x.request_type === 'reimbursement')
    await call('POST', '/draft/tasks/decide', { token: token.andi, json: { ids: step1.map((x: Data) => x.id), status: 'disetujui' } })
    let claims = (await call('GET', '/draft/claims?scope=me', { token: token.budi })).data.data
    assert.equal(claims.find((x: Data) => x.id === small.data.id).status, 'disetujui') // nominal kecil: satu langkah
    assert.equal(claims.find((x: Data) => x.id === big.data.id).status, 'menunggu')   // nominal besar: lanjut ke Admin HR
    const step2 = (await call('GET', '/draft/tasks?scope=admin', { token: token.sari })).data.data.find((x: Data) => x.request_id === big.data.id && x.step_order === 2)
    assert.equal(step2.approver_kind, 'admin_hr')
    await call('POST', '/draft/tasks/decide', { token: token.sari, json: { ids: [step2.id], status: 'disetujui' } })
    claims = (await call('GET', '/draft/claims?scope=me', { token: token.budi })).data.data
    assert.equal(claims.find((x: Data) => x.id === big.data.id).status, 'disetujui')
    assert.equal((await call('GET', '/draft/claims?scope=admin', { token: token.budi })).status, 403)

    const loan = await call('POST', '/draft/loans', { token: token.budi, form: formOf({ principal: '500000', reason: 'Biaya sekolah anak' }) })
    const task = (await call('GET', '/draft/tasks?scope=team', { token: token.andi })).data.data.find((x: Data) => x.request_id === loan.data.id)
    await call('POST', '/draft/tasks/decide', { token: token.andi, json: { ids: [task.id], status: 'disetujui' } })
    const loans = (await call('GET', '/draft/loans?scope=me', { token: token.budi })).data.data
    assert.deepEqual(loans[0].installments, [{ period: today.slice(0, 7), amount: 500_000, paid: false }])
  })

  await t.test('payroll membayar klaim dan memotong kasbon, rekap Coretax', async () => {
    const gp = (await call('GET', '/pay-components', { token: token.sari })).data.data.find((p: Data) => p.code === 'GAJI_POKOK').id
    for (const e of [id.andi, id.budi, id.sari]) await call('PUT', `/employees/${e}/pay-items`, { token: token.sari, json: { items: [{ component_id: gp, amount: 8_000_000 }] } })
    const runId = (await call('POST', '/payroll-runs', { token: token.sari, json: { period: today.slice(0, 7) } })).data.id
    await call('POST', `/payroll-runs/${runId}/calculate`, { token: token.sari })
    const slip = (await call('GET', `/payroll-runs/${runId}/payslips`, { token: token.sari })).data.data.find((s: Data) => s.employee_id === id.budi)
    const names = slip.lines.map((l: Data) => `${l.name}:${l.amount}`)
    assert.ok(names.includes('Reimbursement Transportasi:1500000'))
    assert.ok(names.includes('Potongan kasbon:500000'))
    // Lembur yang disetujui di alur sebelumnya ikut dibayar: upah sejam = 1/173 × upah tetap.
    const overtime = slip.lines.find((l: Data) => l.name === 'Upah lembur')
    assert.ok(overtime && overtime.amount > 0 && overtime.explanation.includes('1/173'))
    assert.equal(slip.gross, 8_000_000 + 1_550_000 + overtime.amount)
    for (const a of (await call('GET', `/payroll-runs/${runId}/anomalies`, { token: token.sari })).data.data.filter((x: Data) => x.severity === 'kritis')) {
      await call('POST', `/payroll-anomalies/${a.id}/resolve`, { token: token.sari })
    }
    assert.equal((await call('POST', `/payroll-runs/${runId}/lock`, { token: token.owner })).data.status, 'dikunci')
    assert.ok((await call('GET', '/draft/claims?scope=me', { token: token.budi })).data.data.every((x: Data) => x.paid))
    assert.equal((await call('GET', '/draft/loans?scope=me', { token: token.budi })).data.data[0].installments[0].paid, true)

    const taxes = (await call('GET', '/draft/taxes', { token: token.sari })).data.data
    const bupot = taxes.find((x: Data) => x.kind === 'bupot_bulanan')
    assert.equal(bupot.employee_count, 3)
    const file = await worker.fetch(new Request(bupot.file_url), env)
    const text = await file.text()
    assert.ok(text.includes('3515010101900002') && text.includes('21-100-01'))
    assert.ok(taxes.some((x: Data) => x.kind === 'a1_tahunan'))
  })

  await t.test('rekrutmen: karier publik, lamaran, penawaran dengan persetujuan', async () => {
    const job = await call('POST', '/draft/jobs', { token: token.sari, json: { title: 'Staf Keuangan', description: 'Mengelola kas', org_unit_id: id.unit, location_id: id.location, employment_type: 'PKWT', status: 'terbit', channels: ['Karier'] } })
    assert.equal(job.data.apply_url, `/karier/${job.data.id}`)
    const pub = await call('GET', '/draft/jobs?scope=public')
    assert.equal(pub.data.data.length, 1)
    assert.equal((await call('GET', '/draft/jobs?scope=admin')).status, 401)
    assert.equal((await call('POST', `/draft/jobs/${job.data.id}/apply`, { form: formOf({ full_name: 'Rina', email: 'rina@contoh.id', phone_wa: '0812', cv: photo() }) })).status, 422)
    assert.equal((await call('POST', `/draft/jobs/${job.data.id}/apply`, { form: formOf({ full_name: 'Rina', email: 'rina@contoh.id', phone_wa: '0812', cv: pdf() }) })).status, 201)
    const app = (await call('GET', '/draft/applications', { token: token.sari })).data.data[0]
    assert.equal(app.stage, 'baru')
    assert.equal((await call('GET', '/draft/candidates', { token: token.sari })).data.data[0].full_name, 'Rina')
    await call('PATCH', `/draft/applications/${app.id}`, { token: token.sari, json: { stage: 'screening', hr_override: true } })
    const interview = await call('POST', '/draft/interviews', { token: token.sari, json: { application_id: app.id, scheduled_at: `${addDays(today, 3)}T09:00:00+07:00`, interviewer_ids: [id.andi], mode: 'online', link: null } })
    assert.equal(interview.status, 201)

    const template = (await call('POST', '/draft/templates', { token: token.sari, json: { title: 'Surat penawaran', body: 'Kepada {{nama}},\nJabatan {{jabatan}} dengan gaji {{gaji}} mulai {{tanggal_mulai}}. <script>alert(1)</script>' } })).data
    const offer = await call('POST', '/draft/offers', { token: token.sari, json: { application_id: app.id, template_id: template.id, salary: 6_000_000, start_date: addDays(today, 30) } })
    assert.equal(offer.status, 201)
    const doc = await worker.fetch(new Request(offer.data.document_url), env)
    const html = await doc.text()
    assert.ok(html.includes('Rp6.000.000') && html.includes('Staf Keuangan'))
    assert.ok(!html.includes('<script>'))
    assert.match(doc.headers.get('Content-Security-Policy')!, /sandbox/)
    assert.equal((await call('POST', `/draft/offers/${offer.data.id}/send`, { token: token.sari })).data.error.code, 'belum_disetujui')
    const task = (await call('GET', '/draft/tasks?scope=admin', { token: token.owner })).data.data.find((x: Data) => x.request_id === offer.data.id)
    assert.equal((await call('POST', '/draft/tasks/decide', { token: token.sari, json: { ids: [task.id], status: 'disetujui' } })).status, 403) // pembuat tidak menyetujui sendiri
    await call('POST', '/draft/tasks/decide', { token: token.owner, json: { ids: [task.id], status: 'disetujui' } })
    assert.equal((await call('POST', `/draft/offers/${offer.data.id}/send`, { token: token.sari })).data.sign_status, 'terkirim')
    await call('PATCH', `/draft/offers/${offer.data.id}`, { token: token.sari, json: { sign_status: 'ditandatangani' } })
    assert.equal((await call('GET', '/draft/applications', { token: token.sari })).data.data[0].stage, 'diterima')
  })

  await t.test('onboarding, dokumen, tanda tangan', async () => {
    await call('POST', '/draft/checklists', { token: token.sari, json: { title: 'Kirim KTP', body: 'Unggah foto KTP' } })
    const task = await call('POST', '/draft/onboarding', { token: token.sari, json: { employee_id: id.budi, title: 'Kirim KTP', owner: 'karyawan', due_date: addDays(today, 7), done: false } })
    assert.equal(task.status, 201)
    const upload = await call('POST', `/draft/onboarding/${task.data.id}/document`, { token: token.budi, form: formOf({ document: pdf() }) })
    assert.equal(upload.data.done, true)
    assert.equal((await call('GET', '/draft/uploads', { token: token.sari })).data.data[0].text, 'cv.pdf')

    const template = (await call('POST', '/draft/templates', { token: token.sari, json: { title: 'Perjanjian kerahasiaan', body: 'Saya {{nama}} menyetujui.' } })).data
    const sig = await call('POST', '/draft/signatures', { token: token.sari, json: { template_id: template.id, employee_id: id.budi } })
    assert.equal(sig.data.signers[0].status, 'menunggu')
    assert.equal((await call('POST', `/draft/signatures/${sig.data.id}/sign`, { token: token.andi })).status, 409)
    const signed = await call('POST', `/draft/signatures/${sig.data.id}/sign`, { token: token.budi, headers: { 'CF-Connecting-IP': '1.2.3.4' } })
    assert.equal(signed.data.status, 'ditandatangani')
    assert.equal((await call('GET', '/draft/signatures?scope=me', { token: token.budi })).data.data.length, 1)
  })

  await t.test('tim manajer dan dashboard', async () => {
    const team = await call('GET', `/draft/team?date=${today}`, { token: token.andi })
    assert.deepEqual(Object.keys(team.data).sort(), ['attendance', 'leave'])
    assert.equal((await call('GET', '/draft/team', { token: token.budi })).status, 403)
    const pending = await call('POST', '/draft/overtime', { token: token.budi, form: formOf({ date: addDays(today, 9), start_time: '18:00', end_time: '19:00', reason: 'Acara', employee_consent: 'true' }) })
    assert.equal(pending.status, 201)
    assert.ok((await call('GET', '/dashboard/summary', { token: token.andi })).data.pending_approvals >= 1)
  })

  await t.test('resign, pesangon, aset memblokir, akun dinonaktifkan', async () => {
    const resign = await call('POST', '/draft/resignations', { token: token.budi, form: formOf({ last_day: addDays(today, 30), reason: 'Melanjutkan studi' }) })
    assert.equal(resign.status, 201)
    assert.equal((await call('GET', '/draft/offboarding?scope=me', { token: token.budi })).data.data.length, 4)
    const asset = await call('POST', '/draft/assets', { token: token.sari, json: { code: 'LPT-01', name: 'Laptop', category: 'Elektronik', purchase_date: '2024-01-01', purchase_value: 12_000_000, holder_employee_id: id.budi } })
    assert.ok(asset.data.book_value < 12_000_000)
    const task = (await call('GET', '/draft/tasks?scope=team', { token: token.andi })).data.data.find((x: Data) => x.request_id === resign.data.id)
    await call('POST', '/draft/tasks/decide', { token: token.andi, json: { ids: [task.id], status: 'disetujui' } })

    const sev = (await call('GET', `/draft/severance/${id.budi}`, { token: token.sari })).data
    assert.equal(sev.reason_code, 'Mengundurkan diri')
    assert.equal(sev.lines[0].amount, 0)
    assert.match(sev.legal_basis, /UU 27\/2026/)

    assert.equal((await call('POST', `/draft/resignations/${resign.data.id}/finish`, { token: token.sari })).data.error.code, 'aset_belum_kembali')
    await call('PATCH', `/draft/assets/${asset.data.id}`, { token: token.sari, json: { ...asset.data, holder_employee_id: null } })
    const done = await call('POST', `/draft/resignations/${resign.data.id}/finish`, { token: token.sari })
    assert.equal(done.data.status, 'selesai')
    assert.equal((await call('GET', '/me', { token: token.budi })).status, 401)
    assert.equal((await call('GET', `/employees/${id.budi}`, { token: token.sari })).data.status, 'resign')
  })
})
