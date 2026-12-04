// Uji alur Fase 3 lewat Worker: Vana, radar, kinerja, belajar, ruang bersama, aduan anonim, dompet, nirlaba.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { enps } from '../src/routes/engagement.ts'
import { ewaAvailable } from '../src/routes/features.ts'
import { performanceBox, progressOf } from '../src/routes/growth.ts'
import { addDays, jakartaDate } from '../src/rules/time.ts'
import { client, testEnv, type Data } from './helpers.ts'

const env = testEnv()
const call = client(worker, env)

/** Pecah text/event-stream menjadi daftar { event, data }. */
const frames = (text: string) => text.trim().split(/\n\n/).map((block) => ({
  event: block.match(/^event: (.*)$/m)?.[1],
  data: JSON.parse(block.match(/^data: (.*)$/m)![1]),
}))

test('aturan Fase 3', () => {
  assert.equal(enps([10, 9, 7, 3]), 25)
  assert.equal(enps([]), null)
  assert.equal(ewaAvailable({ monthlyBase: 6_000_000, presentDays: 10, workdays: 20, limitPct: 30, used: 100_000 }), 800_000)
  assert.equal(ewaAvailable({ monthlyBase: 6_000_000, presentDays: 25, workdays: 20, limitPct: 30, used: 0 }), 1_800_000)
  assert.equal(ewaAvailable({ monthlyBase: 6_000_000, presentDays: 1, workdays: 20, limitPct: 30, used: 500_000 }), 0)
  assert.equal(progressOf([{ target: 10, current: 5 }, { target: 4, current: 8 }]), 75)
  assert.deepEqual([performanceBox(null), performanceBox(4.2), performanceBox(3), performanceBox(1.5)], [2, 3, 2, 1])
})

test('alur Fase 3', async (t) => {
  const today = jakartaDate()
  const id: Record<string, string> = {}
  const token: Record<string, string> = {}
  let companyId = ''

  await t.test('penyiapan', async () => {
    token.owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Yayasan Sava Vana Nawa', owner_name: 'Pemilik' } })).data.token
    const o = { token: token.owner }
    companyId = (await call('GET', '/me', o)).data.company.id
    id.unit = (await call('POST', '/org-units', { ...o, json: { name: 'Program' } })).data.id
    id.posManager = (await call('POST', '/positions', { ...o, json: { name: 'Koordinator', org_unit_id: id.unit } })).data.id
    id.posStaff = (await call('POST', '/positions', { ...o, json: { name: 'Pendamping', org_unit_id: id.unit } })).data.id
    id.location = (await call('POST', '/locations', { ...o, json: { name: 'Kantor', lat: -7.45, lng: 112.7, radius_m: 100 } })).data.id
    const base = { gender: 'L', birth_date: '1990-01-01', join_date: '2022-01-10', org_unit_id: id.unit, work_location_id: id.location, ptkp_status: 'TK/0' }
    id.andi = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'A1', full_name: 'Andi', employment_type: 'PKWTT', position_id: id.posManager } })).data.id
    id.budi = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'B1', full_name: 'Budi', employment_type: 'PKWT', position_id: id.posStaff, manager_id: id.andi } })).data.id
    id.sari = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'S1', full_name: 'Sari', gender: 'P', employment_type: 'PKWTT', position_id: id.posStaff } })).data.id
    token.andi = (await call('POST', '/users', { ...o, json: { role: 'manajer', employee_id: id.andi } })).data.token
    token.budi = (await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: id.budi } })).data.token
    token.sari = (await call('POST', '/users', { ...o, json: { role: 'admin_hr', employee_id: id.sari } })).data.token
    const contract = await call('POST', '/contracts', { ...o, json: { employee_id: id.budi, type: 'PKWT', start_date: addDays(today, -300), end_date: addDays(today, 20) } })
    assert.equal(contract.status, 201)
  })

  await t.test('feature flag: mati bawaan, hanya Pemilik yang menyalakan', async () => {
    assert.deepEqual((await call('GET', '/features', { token: token.budi })).data, { wallet_enabled: false, nonprofit_mode: false })
    assert.equal((await call('GET', '/wallet', { token: token.budi })).data.error.code, 'fitur_nonaktif')
    assert.equal((await call('GET', '/nonprofit/workspace', { token: token.sari })).data.error.code, 'fitur_nonaktif')
    assert.equal((await call('PATCH', '/company', { token: token.sari, json: { wallet_enabled: true } })).status, 403)
  })

  await t.test('radar kepatuhan', async () => {
    assert.equal((await call('GET', '/compliance/items', { token: token.budi })).status, 403)
    const items = (await call('GET', '/compliance/items', { token: token.sari })).data.data as Data[]
    const ending = items.find((i) => i.id === 'kontrak-berakhir')
    assert.equal(ending.affected_count, 1)
    assert.equal(ending.due_date, addDays(today, 20))
    assert.ok(items.some((i) => i.id === 'upah-umk'))
    assert.ok(items.some((i) => i.id === 'pajak-nik' && i.affected_count === 3))
    assert.ok(items.every((i) => ['kontrak', 'lembur', 'upah', 'bpjs', 'pajak', 'data_pribadi'].includes(i.category)))
    assert.equal(items.some((i) => i.category === 'bpjs'), false, 'tenggat setoran muncul setelah payroll dipakai')
    const previous = new Date(Date.parse(today.slice(0, 7) + '-01') - 86_400_000).toISOString().slice(0, 7)
    assert.equal((await call('POST', '/payroll-runs', { token: token.owner, json: { period: previous } })).status, 201)
    const withPayroll = (await call('GET', '/compliance/items', { token: token.sari })).data.data as Data[]
    for (const key of ['pajak-pph21', 'bpjs-tk', 'bpjs-kes', 'pajak-payroll']) assert.ok(withPayroll.some((i) => i.id === key), key)
    const pph = withPayroll.find((i) => i.id === 'pajak-pph21')
    assert.ok(pph.due_date >= today && ![0, 6].includes(new Date(pph.due_date + 'T00:00:00Z').getUTCDay()), 'tenggat PPh 21 di hari kerja')
    const rank = items.map((i) => ['kritis', 'peringatan', 'info'].indexOf(i.severity))
    assert.deepEqual(rank, [...rank].sort((a, b) => a - b), 'urut dari kritis ke info')
  })

  await t.test('Tanya Vana: SSE, riwayat per pengguna, usulan dengan persetujuan', async () => {
    assert.deepEqual((await call('GET', '/assistant/history', { token: token.budi })).data.data, [])
    const res = await call('POST', '/assistant/messages', { token: token.budi, json: { content: 'Berapa sisa cuti saya?' } })
    assert.equal(res.status, 200)
    assert.match(res.res.headers.get('content-type')!, /text\/event-stream/)
    const list = frames(res.data.text)
    const done = list.at(-1)!
    assert.equal(done.event, 'done')
    assert.equal(list.filter((f) => f.event === 'delta').map((f) => f.data.text).join(''), done.data.content)
    assert.match(done.data.content, /Saldo cuti Anda/)
    assert.deepEqual(done.data.sources, [{ label: 'Saldo cuti', link: '/app/cuti' }])
    assert.equal((await call('GET', '/assistant/history?page=1', { token: token.budi })).data.meta.total, 2)
    assert.equal((await call('GET', '/assistant/history', { token: token.andi })).data.data.length, 0)

    const help = frames((await call('POST', '/assistant/messages', { token: token.budi, json: { content: 'Siapa presiden?' } })).data.text).at(-1)!
    assert.match(help.data.content, /belum mengenali/)
    const kontrakBudi = frames((await call('POST', '/assistant/messages', { token: token.budi, json: { content: 'kontrak siapa yang habis?' } })).data.text).at(-1)!
    assert.equal(kontrakBudi.data.proposed_actions.length, 0)

    const asked = frames((await call('POST', '/assistant/messages', { token: token.sari, json: { content: 'Kontrak siapa yang berakhir bulan depan?' } })).data.text).at(-1)!
    assert.match(asked.data.content, /Budi/)
    const proposal = asked.data.proposed_actions[0]
    assert.equal(proposal.kind, 'contract_reminder')
    assert.equal((await call('POST', `/assistant/actions/${proposal.id}/approve`, { token: token.budi })).status, 404)
    const before = (await call('GET', '/notifications', { token: token.sari })).data.data.length
    const ok = await call('POST', `/assistant/actions/${proposal.id}/approve`, { token: token.sari, headers: { 'Idempotency-Key': proposal.id } })
    assert.deepEqual(ok.data, { status: 'disetujui' })
    await call('POST', `/assistant/actions/${proposal.id}/approve`, { token: token.sari, headers: { 'Idempotency-Key': proposal.id } })
    const after = (await call('GET', '/notifications', { token: token.sari })).data.data
    assert.equal(after.length, before + 1)
    assert.equal(after[0].title, 'Pengingat: tinjau kontrak')
  })

  await t.test('kinerja: siklus, OKR, 360, 1-on-1, kalibrasi', async () => {
    const s = { token: token.sari }
    const cycle = await call('POST', '/performance/cycles', { ...s, json: { name: 'Semester II', start_date: addDays(today, -30), end_date: addDays(today, 30) } })
    assert.equal(cycle.status, 201)
    assert.equal(cycle.data.stage, 'perencanaan')
    id.cycle = cycle.data.id
    assert.equal((await call('POST', '/performance/cycles', { ...s, json: { name: 'Salah', start_date: today, end_date: addDays(today, -1) } })).status, 422)
    const review = { cycle_id: id.cycle, employee_id: id.budi, kind: 'atasan', answers: [{ question: 'Kolaborasi?', score: 4, comment: 'Baik' }] }
    assert.equal((await call('POST', '/reviews', { token: token.andi, json: review })).data.error.code, 'tahap_tidak_sesuai')
    assert.equal((await call('PATCH', `/performance/cycles/${id.cycle}`, { ...s, json: { stage: 'evaluasi' } })).data.stage, 'evaluasi')

    const company = await call('POST', '/objectives', { ...s, json: { owner_kind: 'perusahaan', title: 'Jangkauan program', key_results: [{ title: 'Kegiatan', target: 10, unit: 'kegiatan' }] } })
    assert.equal(company.status, 201)
    const own = await call('POST', '/objectives', { ...s, json: { owner_kind: 'karyawan', owner_id: id.budi, title: 'Kelas warga', parent_id: company.data.id, key_results: [{ title: 'Kelas', target: 4 }] } })
    assert.equal((await call('POST', `/objectives/${company.data.id}/key-results/${company.data.key_results[0].id}/check-ins`, { token: token.budi, json: { current: 3 } })).status, 403)
    const checked = await call('POST', `/objectives/${own.data.id}/key-results/${own.data.key_results[0].id}/check-ins`, { token: token.budi, json: { current: 2 } })
    assert.equal(checked.data.progress, 50)

    assert.equal((await call('POST', '/reviews', { token: token.andi, json: review })).status, 201)
    assert.equal((await call('POST', '/reviews', { token: token.andi, json: review })).data.error.code, 'sudah_menilai')
    assert.equal((await call('POST', '/reviews', { token: token.budi, json: { ...review, employee_id: id.andi, kind: 'atasan' } })).status, 403)
    assert.equal((await call('POST', '/reviews', { token: token.budi, json: { ...review, employee_id: id.andi, kind: 'bawahan', answers: [{ question: 'Arahan?', score: 5, comment: '' }] } })).status, 201)
    assert.equal((await call('POST', '/reviews', { token: token.budi, json: { ...review, answers: [{ question: 'x', score: 9 }] } })).status, 422)
    assert.equal((await call('POST', '/one-on-ones', { token: token.andi, json: { employee_id: id.budi, cycle_id: id.cycle, note: 'Rencana kelas', date: today } })).status, 201)
    assert.equal((await call('POST', '/one-on-ones', { token: token.budi, json: { employee_id: id.sari, cycle_id: id.cycle, note: 'x' } })).status, 403)

    const budiView = (await call('GET', '/performance/workspace', { token: token.budi })).data
    assert.equal(budiView.reviews.filter((r: Data) => r.employee_id === id.budi).length, 0, 'penilaian tentang diri sendiri tersembunyi sebelum rilis')
    assert.equal(budiView.reviews.length, 1)
    assert.equal(budiView.notes.length, 1)
    assert.deepEqual(budiView.calibration, [])
    assert.ok(budiView.evidence[0].highlights.some((h: string) => /check-in/.test(h)))
    const andiView = (await call('GET', '/performance/workspace', { token: token.andi })).data
    assert.equal(andiView.reviews.find((r: Data) => r.kind === 'bawahan'), undefined, 'penilaian bawahan tentang manajer tersembunyi sebelum rilis')

    const admin = (await call('GET', `/performance/workspace?cycle_id=${id.cycle}`, s)).data
    assert.equal(admin.objectives.length, 2)
    assert.equal(admin.objectives.find((o: Data) => o.id === own.data.id).parent_id, company.data.id)
    assert.equal(admin.calibration.length, 3)
    assert.equal(admin.calibration.find((x: Data) => x.employee_id === id.budi).performance, 3)
    assert.ok(admin.evidence.find((e: Data) => e.employee_id === id.budi).highlights.some((h: string) => /skor penilaian 4/.test(h)))
    const moved = await call('PATCH', `/review-cycles/${id.cycle}/calibration/${id.budi}`, { ...s, json: { employee_id: id.budi, performance: 2, potential: 3, final_rating: null } })
    assert.equal(moved.status, 200)
    assert.equal((await call('GET', '/performance/workspace', s)).data.calibration.find((x: Data) => x.employee_id === id.budi).potential, 3)
    assert.equal((await call('PATCH', `/review-cycles/${id.cycle}/calibration/${id.budi}`, { token: token.andi, json: { performance: 1, potential: 1 } })).status, 403)

    await call('PATCH', `/performance/cycles/${id.cycle}`, { ...s, json: { stage: 'rilis' } })
    assert.equal((await call('PATCH', `/review-cycles/${id.cycle}/calibration/${id.budi}`, { ...s, json: { performance: 1, potential: 1 } })).data.error.code, 'sudah_dirilis')
    const released = (await call('GET', '/performance/workspace', { token: token.andi })).data
    assert.equal(released.reviews.find((r: Data) => r.kind === 'bawahan').reviewer_id, '', 'penilai bawahan disamarkan')
  })

  await t.test('belajar: katalog, rekomendasi, kuis, sertifikat', async () => {
    const s = { token: token.sari }
    assert.equal((await call('POST', '/courses', { ...s, json: { title: 'Video', kind: 'video', url: 'http://contoh.id/a.mp4' } })).status, 422)
    assert.equal((await call('POST', '/courses', { ...s, json: { title: 'Kuis', kind: 'kuis', question: 'Siapa?', options: ['A', 'B'], answer: 'C' } })).status, 422)
    const quiz = await call('POST', '/courses', { ...s, json: { title: 'Kuis pengenalan', kind: 'kuis', duration_min: 2, question: 'Siapa koordinator?', options: ['Koordinator program', 'Pengunjung'], answer: 'Koordinator program', mandatory: true } })
    assert.equal(quiz.status, 201)
    await call('POST', '/courses', { ...s, json: { title: 'Panduan lapangan', kind: 'dokumen', url: 'https://contoh.id/panduan.pdf', position_id: id.posStaff } })
    assert.equal((await call('POST', '/courses', { token: token.budi, json: { title: 'x' } })).status, 403)

    const catalog = (await call('GET', '/learning/catalog', { token: token.budi })).data
    assert.equal(catalog.courses.length, 2)
    assert.deepEqual(catalog.recommendations.map((r: Data) => r.reason).sort(), ['Sesuai jabatan Anda.', 'Wajib untuk semua karyawan.'])
    const material = (await call('GET', `/courses/${quiz.data.id}/material`, { token: token.budi })).data
    assert.deepEqual(material, { url: null, question: 'Siapa koordinator?', options: ['Koordinator program', 'Pengunjung'] })

    const enrolled = await call('POST', '/enrollments', { token: token.budi, json: { course_id: quiz.data.id } })
    assert.equal(enrolled.status, 201)
    assert.equal(enrolled.data.recommended_reason, 'Wajib untuk semua karyawan.')
    assert.equal((await call('POST', '/enrollments', { token: token.budi, json: { course_id: quiz.data.id } })).data.id, enrolled.data.id)
    assert.equal((await call('POST', `/enrollments/${enrolled.data.id}/complete`, { token: token.andi, json: { answer: 'Koordinator program' } })).status, 404)
    assert.equal((await call('POST', `/enrollments/${enrolled.data.id}/complete`, { token: token.budi, json: { answer: 'Pengunjung' } })).data.error.code, 'jawaban_salah')
    const done = await call('POST', `/enrollments/${enrolled.data.id}/complete`, { token: token.budi, json: { answer: ' koordinator  program ' } })
    assert.equal(done.data.status, 'selesai')
    const cert = await worker.fetch(new Request(done.data.certificate_url), env)
    assert.equal(cert.status, 200)
    assert.match(await cert.text(), /Budi[\s\S]*Kuis pengenalan/)
    const after = (await call('GET', '/learning/catalog', { token: token.budi })).data
    assert.equal(after.recommendations.length, 1)
  })

  await t.test('ruang bersama: pengumuman, survei, apresiasi', async () => {
    assert.equal((await call('POST', '/announcements', { token: token.budi, json: { title: 'x', body: 'y' } })).status, 403)
    assert.equal((await call('POST', '/announcements', { token: token.sari, json: { title: 'Rapat program', body: 'Jumat pagi.' } })).status, 201)
    const survey = await call('POST', '/surveys', { token: token.sari, json: {
      title: 'Suara tim', anonymous: true, questions: ['Seberapa besar kemungkinan Anda merekomendasikan organisasi ini?', 'Beban kerja wajar?'],
    } })
    assert.equal(survey.status, 201)
    assert.equal((await call('POST', `/surveys/${survey.data.id}/responses`, { json: { answers: [11, 5] } })).status, 422)
    for (const answers of [[10, 8], [9, 6]]) {
      assert.equal((await call('POST', `/surveys/${survey.data.id}/responses`, { json: { answers } })).status, 201)
    }
    const few = (await call('GET', `/surveys/${survey.data.id}/results`, { token: token.sari })).data
    assert.equal(few.enps, null)
    assert.equal(few.by_question[0].average, null)
    assert.equal(few.response_rate, 67)
    await call('POST', `/surveys/${survey.data.id}/responses`, { json: { answers: [4, 7] } })
    const enough = (await call('GET', `/surveys/${survey.data.id}/results`, { token: token.sari })).data
    assert.equal(enough.response_rate, 100)
    assert.equal(enough.enps, 33)
    assert.equal(enough.by_question[1].average, 7)
    assert.equal((await env.DB.prepare('SELECT COUNT(*) n FROM survey_responses WHERE employee_id IS NOT NULL').first())!.n, 0)

    const named = await call('POST', '/surveys', { token: token.sari, json: { title: 'Bertanda', anonymous: false, questions: ['Puas?'] } })
    assert.equal((await call('POST', `/surveys/${named.data.id}/responses`, { json: { answers: [7] } })).status, 401)
    await call('POST', `/surveys/${named.data.id}/responses`, { token: token.budi, json: { answers: [7] } })
    await call('POST', `/surveys/${named.data.id}/responses`, { token: token.budi, json: { answers: [9] } })
    assert.equal((await env.DB.prepare('SELECT COUNT(*) n FROM survey_responses WHERE survey_id = ?').bind(named.data.id).first())!.n, 1)

    assert.equal((await call('GET', '/directory', { token: token.budi })).data.data.length, 3)
    assert.equal((await call('POST', '/kudos', { token: token.budi, json: { to_id: id.budi, message: 'Hebat', value_tag: 'B' } })).status, 422)
    assert.equal((await call('POST', '/kudos', { token: token.budi, json: { to_id: id.andi, message: 'Hebat', value_tag: 'Z' } })).status, 422)
    const kudos = await call('POST', '/kudos', { token: token.budi, json: { to_id: id.andi, message: 'Terima kasih pendampingannya', value_tag: 'K' } })
    assert.equal(kudos.data.to_name, 'Andi')
    const space = (await call('GET', '/engagement', { token: token.andi })).data
    assert.equal(space.announcements.length, 1)
    assert.equal(space.surveys.length, 2)
    assert.equal(space.kudos[0].from_id, id.budi)
    assert.equal((await call('GET', '/notifications', { token: token.andi })).data.data[0].title, 'Anda mendapat apresiasi')
  })

  await t.test('aduan anonim: tanpa identitas, kode pelacakan', async () => {
    const sent = await call('POST', '/grievances', { json: { category: 'Lingkungan kerja', message: 'Ruang istirahat terlalu sempit.' } })
    assert.equal(sent.status, 201)
    const code = sent.data.id as string
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    const stored = (await env.DB.prepare('SELECT * FROM grievances').first())!
    assert.ok(!JSON.stringify(stored).includes(code), 'kode tidak disimpan mentah')
    assert.match(String(stored.created_on), /^\d{4}-\d{2}-\d{2}$/)
    assert.equal((await call('POST', '/grievances', { json: { category: 'Lainnya', message: 'pendek' } })).status, 422)

    assert.equal((await call('GET', '/grievances', { token: token.budi })).status, 403)
    const list = (await call('GET', '/grievances', { token: token.sari })).data.data
    assert.equal(list.length, 1)
    assert.equal((await call('POST', `/grievances/${list[0].id}/reply`, { token: token.sari, json: { reply: 'Akan ditata ulang bulan ini.' } })).data.status, 'ditanggapi')
    const looked = (await call('POST', '/grievances/lookup', { json: { id: code.toLowerCase() } })).data
    assert.equal(looked.reply, 'Akan ditata ulang bulan ini.')
    assert.equal((await call('POST', '/grievances/lookup', { json: { id: 'AAAA-BBBB-CCCC' } })).data, null)
    assert.equal((await call('GET', '/notifications', { token: token.sari })).data.data.some((n: Data) => n.title === 'Aduan anonim baru'), true)
  })

  await t.test('dompet: EWA menjadi kasbon, donasi', async () => {
    assert.equal((await call('PATCH', '/company', { token: token.owner, json: { wallet_enabled: true, ewa_fee: 2500, donation_partners: ['LAZISNU Wage'] } })).data.wallet_enabled, true)
    const components = (await call('GET', '/pay-components', { token: token.owner })).data.data
    const gp = components.find((p: Data) => p.code === 'GAJI_POKOK').id
    await call('PUT', `/employees/${id.budi}/pay-items`, { token: token.owner, json: { items: [{ component_id: gp, amount: 6_000_000 }] } })
    const empty = (await call('GET', '/wallet', { token: token.budi })).data
    assert.equal(empty.wallet.ewa_available, 0, 'belum ada hari hadir')
    assert.equal(empty.wallet.coop_savings, 0)
    assert.deepEqual(empty.partners, ['LAZISNU Wage'])
    await env.DB.prepare("INSERT INTO attendance (id, company_id, employee_id, date, check_in_at, status) VALUES (?, ?, ?, ?, ?, 'hadir')")
      .bind(crypto.randomUUID(), companyId, id.budi, today, `${today}T07:55:00+07:00`).run()
    const available = (await call('GET', '/wallet', { token: token.budi })).data.wallet.ewa_available
    assert.ok(available > 0)
    assert.equal((await call('POST', '/wallet/ewa/quotes', { token: token.budi, json: { amount: available + 1 } })).status, 422)
    const quote = await call('POST', '/wallet/ewa/quotes', { token: token.budi, json: { amount: available } })
    assert.equal(quote.data.fee, 2500)
    const first = await call('POST', '/wallet/ewa/requests', { token: token.budi, json: { quote_id: quote.data.id }, headers: { 'Idempotency-Key': quote.data.id } })
    assert.equal(first.data.status, 'menunggu')
    const replay = await call('POST', '/wallet/ewa/requests', { token: token.budi, json: { quote_id: quote.data.id }, headers: { 'Idempotency-Key': quote.data.id } })
    assert.equal(replay.data.id, first.data.id)
    assert.equal((await call('POST', '/wallet/ewa/requests', { token: token.budi, json: { quote_id: quote.data.id } })).data.error.code, 'penawaran_tidak_berlaku')
    const loans = (await call('GET', '/draft/loans?scope=me', { token: token.budi })).data.data
    assert.equal(loans[0].principal, available + 2500)
    assert.equal((await call('GET', '/wallet', { token: token.budi })).data.wallet.ewa_available, 0)
    const task = (await call('GET', '/draft/tasks?scope=team', { token: token.andi })).data.data.find((x: Data) => x.request_id === loans[0].id)
    assert.ok(task, 'EWA masuk kotak persetujuan atasan')

    assert.equal((await call('POST', '/wallet/donations', { token: token.budi, json: { kind: 'zakat', partner_name: 'Lembaga lain', amount: 50_000, recurring: false } })).status, 422)
    const donation = await call('POST', '/wallet/donations', { token: token.budi, json: { kind: 'infak', partner_name: 'LAZISNU Wage', amount: 50_000, recurring: true } })
    assert.equal(donation.status, 201)
    assert.match(await (await worker.fetch(new Request(donation.data.receipt_url), env)).text(), /Bukti pencatatan donasi[\s\S]*Rp50\.000/)
  })

  await t.test('nirlaba: relawan, honor, laporan donatur', async () => {
    await call('PATCH', '/company', { token: token.owner, json: { nonprofit_mode: true } })
    assert.equal((await call('GET', '/nonprofit/workspace', { token: token.budi })).status, 403)
    const arum = await call('POST', '/volunteers', { token: token.sari, json: { full_name: 'Arum', phone_wa: '081234567890', program: 'Kelas warga', active: true } })
    const tono = await call('POST', '/volunteers', { token: token.sari, json: { full_name: 'Tono', phone_wa: '', program: 'Kelas warga', active: false } })
    assert.equal((await call('POST', '/volunteers', { token: token.sari, json: { full_name: 'X', phone_wa: 'abc', program: 'P' } })).status, 422)
    assert.equal((await call('POST', '/activity-pay', { token: token.sari, json: { activity_name: 'Kelas', date: today, person_id: tono.data.id, amount: 100_000 } })).status, 422)
    const pay = await call('POST', '/activity-pay', { token: token.sari, json: { activity_name: 'Pendampingan kelas', date: today, person_id: arum.data.id, amount: 150_000 } })
    assert.equal(pay.data.status, 'diajukan')
    await call('POST', '/activity-pay', { token: token.sari, json: { activity_name: 'Pendampingan kelas', date: today, person_id: arum.data.id, amount: 50_000 } })
    assert.equal((await call('PATCH', `/activity-pay/${pay.data.id}`, { token: token.sari, json: { status: 'dibayar' } })).data.status, 'dibayar')
    assert.equal((await call('PATCH', `/volunteers/${tono.data.id}`, { token: token.sari, json: { active: true } })).data.active, true)
    const report = (await call('GET', '/nonprofit/workspace', { token: token.sari })).data.reports
    assert.deepEqual(report, [{ period: today.slice(0, 7), program: 'Kelas warga', volunteers: 1, activities: 1, honor_total: 200_000 }])
  })
})
