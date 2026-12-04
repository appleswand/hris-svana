// Uji alur Fase 4 lewat Worker: entitas, konsolidasi, risiko, simulasi, peran, audit, privasi, SSO, branding, integrasi, kunci API, webhook.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hmac } from '../src/crypto.ts'
import worker from '../src/index.ts'
import { riskLevel, turnover } from '../src/routes/enterprise.ts'
import { addDays, jakartaDate } from '../src/rules/time.ts'
import { client, testEnv, type Data } from './helpers.ts'

const env = testEnv()
const call = client(worker, env)

test('aturan Fase 4', () => {
  assert.equal(turnover(98, 4), 4)
  assert.equal(turnover(0, 0), 0)
  assert.deepEqual([riskLevel(0.15), riskLevel(0.3), riskLevel(0.5)], ['rendah', 'sedang', 'tinggi'])
})

test('alur Fase 4', async (t) => {
  const today = jakartaDate()
  const id: Record<string, string> = {}
  const token: Record<string, string> = {}
  let companyId = ''

  await t.test('penyiapan', async () => {
    token.owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Svana Nusantara', owner_name: 'Pemilik' } })).data.token
    const o = { token: token.owner }
    companyId = (await call('GET', '/me', o)).data.company.id
    id.unit = (await call('POST', '/org-units', { ...o, json: { name: 'Operasional' } })).data.id
    const pos = (await call('POST', '/positions', { ...o, json: { name: 'Staf', org_unit_id: id.unit } })).data.id
    const loc = (await call('POST', '/locations', { ...o, json: { name: 'Kantor', lat: -7.45, lng: 112.7, radius_m: 100 } })).data.id
    const base = { gender: 'L', birth_date: '1990-01-01', org_unit_id: id.unit, position_id: pos, work_location_id: loc, ptkp_status: 'TK/0' }
    id.andi = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'A1', full_name: 'Andi', join_date: '2020-01-01', employment_type: 'PKWTT' } })).data.id
    id.budi = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'B1', full_name: 'Budi', join_date: addDays(today, -100), employment_type: 'PKWT',
      manager_id: id.andi, email: 'budi@contoh.id', phone_wa: '081234567890' } })).data.id
    id.sari = (await call('POST', '/employees', { ...o, json: { ...base, employee_no: 'S1', full_name: 'Sari', join_date: '2021-01-01', employment_type: 'PKWTT' } })).data.id
    token.andi = (await call('POST', '/users', { ...o, json: { role: 'manajer', employee_id: id.andi } })).data.token
    token.budi = (await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: id.budi } })).data.token
    token.sari = (await call('POST', '/users', { ...o, json: { role: 'admin_hr', employee_id: id.sari } })).data.token
    await call('POST', '/contracts', { ...o, json: { employee_id: id.budi, type: 'PKWT', start_date: addDays(today, -100), end_date: addDays(today, 30) } })
    const gp = (await call('GET', '/pay-components', o)).data.data.find((p: Data) => p.code === 'GAJI_POKOK').id
    await call('PUT', `/employees/${id.budi}/pay-items`, { ...o, json: { items: [{ component_id: gp, amount: 4_000_000 }] } })
    await call('PUT', `/employees/${id.andi}/pay-items`, { ...o, json: { items: [{ component_id: gp, amount: 8_000_000 }] } })
  })

  await t.test('entitas dan daftar karyawan berhalaman', async () => {
    const s = { token: token.sari }
    const first = (await call('GET', '/entities', s)).data.data
    assert.deepEqual(first, [{ id: companyId, name: 'Svana Nusantara', npwp_masked: '', parent_entity_id: null, headcount: 3 }])
    const mitra = await call('POST', '/entities', { ...s, json: { name: 'Svana Mitra', npwp: '0123456789012345' } })
    assert.equal(mitra.status, 201)
    assert.equal(mitra.data.parent_entity_id, companyId)
    assert.match(mitra.data.npwp_masked, /\*/)
    id.mitra = mitra.data.id
    assert.equal((await call('PATCH', `/entities/${companyId}`, { ...s, json: { parent_entity_id: id.mitra } })).status, 422)
    assert.equal((await call('PATCH', `/entities/${id.mitra}`, { ...s, json: { parent_entity_id: id.mitra } })).status, 422)
    assert.equal((await call('GET', '/entities', { token: token.budi })).status, 403)
    assert.equal((await call('PATCH', `/employees/${id.budi}`, { ...s, json: { entity_id: 'tidak-ada' } })).status, 422)
    assert.equal((await call('PATCH', `/employees/${id.budi}`, { ...s, json: { entity_id: id.mitra } })).data.entity_id, id.mitra)
    assert.deepEqual((await call('GET', `/employees?entity_id=${id.mitra}`, s)).data.data.map((e: Data) => e.full_name), ['Budi'])
    assert.equal((await call('GET', '/employees?entity_id=all&employment_type=PKWTT', s)).data.data.length, 2)
    const page = (await call('GET', '/employees?page=2&per_page=2', s)).data
    assert.deepEqual(page.meta, { page: 2, per_page: 2, total: 3 })
    assert.equal(page.data.length, 1)
  })

  await t.test('konsolidasi dan risiko keluar', async () => {
    const s = { token: token.sari }
    const sum = (await call('GET', '/consolidated-summary?entity_id=all', s)).data
    assert.equal(sum.entities.length, 2)
    assert.equal(sum.totals.headcount, 3)
    assert.equal(sum.entities.find((e: Data) => e.entity_id === id.mitra).headcount, 1)
    assert.equal(sum.totals.payroll_total, 0, 'belum ada payroll dikunci')
    assert.equal(typeof sum.totals.compliance_critical, 'number')
    assert.equal((await call('GET', `/consolidated-summary?entity_id=${id.mitra}`, s)).data.entities.length, 1)
    assert.equal((await call('GET', '/consolidated-summary?entity_id=asing', s)).status, 404)

    const risks = (await call('GET', '/analytics/attrition?entity_id=all', s)).data.data
    assert.equal(risks.length, 1)
    assert.equal(risks[0].employee_id, id.budi)
    assert.equal(risks[0].risk, 'tinggi')
    assert.equal(risks[0].org_unit_name, 'Operasional')
    assert.deepEqual(risks[0].factors.map((f: Data) => f.weight), [0.3, 0.2])
    assert.equal((await call('GET', `/analytics/attrition?entity_id=${companyId}`, s)).data.data.length, 0)
  })

  await t.test('simulasi biaya', async () => {
    const s = { token: token.sari }
    assert.equal((await call('POST', '/simulations/preview', { ...s, json: { name: 'x', inputs: [{ kind: 'mogok', value: 1, scope: 'all' }] } })).status, 422)
    const preview = (await call('POST', '/simulations/preview', { ...s, json: {
      name: 'UMK 2027', inputs: [{ kind: 'kenaikan_umk', value: 5_000_000, scope: 'all' }, { kind: 'tambah_karyawan', value: 2, scope: id.mitra }],
    } })).data
    const r = preview.result
    assert.equal(r.by_entity.reduce((t: number, l: Data) => t + l.before, 0), r.monthly_cost_before)
    assert.equal(r.by_entity.reduce((t: number, l: Data) => t + l.after, 0), r.monthly_cost_after)
    const mitra = r.by_entity.find((l: Data) => l.name === 'Svana Mitra')
    // Budi naik Rp1.000.000 ke UMK; ditambah 2 orang baru seharga biaya Budi sebelum naik, dan iuran BPJS perusahaan ikut naik.
    assert.ok(mitra.after > mitra.before + 1_000_000 + 2 * mitra.before)
    assert.match(r.notes[0], /^1 karyawan PKWTT\/PKWT dinaikkan ke UMK Rp5\.000\.000/)
    assert.ok(r.by_unit.some((u: Data) => u.name === 'Karyawan baru'))
    assert.equal((await call('GET', '/simulations?entity_id=all', s)).data.data.length, 0, 'pratinjau belum disimpan')
    assert.equal((await call('POST', '/simulations', { ...s, json: { preview_id: preview.id } })).status, 201)
    assert.equal((await call('GET', '/simulations?entity_id=all', s)).data.data[0].name, 'UMK 2027')
    assert.equal((await call('GET', `/simulations?entity_id=${id.mitra}`, s)).data.data.length, 1)
  })

  await t.test('peran sistem dan aturan field', async () => {
    const s = { token: token.sari }
    assert.deepEqual((await call('GET', '/role-definitions', s)).data.data.map((r: Data) => r.id), ['admin_hr', 'owner', 'manajer', 'karyawan'])
    assert.equal((await call('POST', '/role-definitions', { ...s, json: { name: 'Auditor' } })).data.error.code, 'peran_khusus_belum_didukung')
    assert.equal((await call('PUT', '/role-definitions/manajer', { ...s, json: { permissions: ['payroll.read'], field_rules: [] } })).data.error.code, 'izin_tetap')
    const saved = await call('PUT', '/role-definitions/manajer', { ...s, json: { permissions: ['employees.read'], field_rules: [
      { entity: 'employee', field: 'phone_wa', access: 'sembunyi' }, { entity: 'employee', field: 'email', access: 'tersamar' },
    ] } })
    assert.equal(saved.data.field_rules.length, 2)
    const seen = (await call('GET', `/employees/${id.budi}`, { token: token.andi })).data
    assert.equal(seen.phone_wa, '')
    assert.equal(seen.email, 'b***@contoh.id')
    assert.equal((await call('GET', `/employees/${id.budi}`, { token: token.budi })).data.phone_wa, '081234567890', 'data sendiri utuh')
    assert.equal((await call('GET', `/employees/${id.budi}`, s)).data.email, 'budi@contoh.id')
  })

  await t.test('log audit', async () => {
    const s = { token: token.sari }
    await call('PATCH', `/employees/${id.andi}`, { ...s, json: { phone_wa: '0811111111' }, headers: { 'CF-Connecting-IP': '203.0.113.7' } })
    const rows = (await call('GET', '/audit-logs?action=ubah&entity=employees&per_page=1&page=1', s)).data
    assert.equal(rows.meta.per_page, 1)
    assert.ok(rows.meta.total >= 2)
    assert.equal(rows.data[0].entity_id, id.andi)
    assert.equal(rows.data[0].ip, '203.0.113.7')
    assert.equal(rows.data[0].actor_name, 'Sari')
    const mitraRows = (await call('GET', `/audit-logs?entity_id=${id.mitra}`, s)).data.data
    assert.ok(mitraRows.length >= 1 && mitraRows.every((r: Data) => r.entity_id === id.budi))
    assert.equal((await call('GET', '/audit-logs', { token: token.budi })).status, 403)
    await call('POST', '/grievances', { json: { category: 'Lainnya', message: 'Pesan anonim untuk uji audit.' } })
    assert.equal((await env.DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE entity = 'grievances'").first())!.n, 0, 'aduan anonim tidak diaudit')
  })

  await t.test('pusat privasi', async () => {
    const b = { token: token.budi }, s = { token: token.sari }
    assert.equal((await call('POST', '/me/privacy/requests', { ...b, json: { kind: 'koreksi', detail: '' } })).status, 422)
    const req = await call('POST', '/me/privacy/requests', { ...b, json: { kind: 'tarik_persetujuan', detail: 'Foto untuk publikasi' } })
    assert.equal(req.data.due_date, addDays(today, 3))
    const radar = (await call('GET', '/compliance/items', s)).data.data
    assert.ok(radar.some((i: Data) => i.id === 'data-permintaan'))
    const admin = (await call('GET', '/privacy?page=1&per_page=50', s)).data
    assert.equal(admin.requests.meta.total, 1)
    assert.equal(admin.retention[0].keep_years, 10)
    assert.equal((await call('GET', '/privacy', b)).status, 403)
    assert.equal((await call('PATCH', `/privacy/requests/${req.data.id}`, { ...s, json: { status: 'ditangani' } })).data.handled_by, (await call('GET', '/me', s)).data.user_id)
    const mine = (await call('GET', '/me/privacy', b)).data
    assert.deepEqual(mine.consents.data.map((x: Data) => [x.purpose, x.granted]), [['Foto untuk publikasi', false]])
    assert.equal(mine.requests.data[0].status, 'ditangani')
    await call('PUT', '/privacy/retention', { ...s, json: { data_category: 'Berkas lamaran kandidat', keep_years: 2 } })
    assert.equal((await call('GET', '/privacy', s)).data.retention.find((r: Data) => r.data_category === 'Berkas lamaran kandidat').keep_years, 2)
    const incident = await call('POST', '/privacy/incidents', { ...s, json: { severity: 'sedang' } })
    assert.ok((await call('GET', '/compliance/items', s)).data.data.some((i: Data) => i.id === 'data-insiden' && i.severity === 'kritis'))
    await call('PATCH', `/privacy/incidents/${incident.data.id}`, { ...s, json: { notified: true, status: 'dilaporkan' } })
    assert.equal((await call('GET', '/compliance/items', s)).data.data.some((i: Data) => i.id === 'data-insiden'), false)
  })

  await t.test('SSO, branding, integrasi', async () => {
    const s = { token: token.sari }
    assert.equal((await call('PUT', '/sso/settings', { ...s, json: { providers: ['github'], two_step_roles: [] } })).status, 422)
    await call('PUT', '/sso/settings', { ...s, json: { providers: ['google'], two_step_roles: ['admin_hr'] } })
    assert.deepEqual((await call('GET', '/sso/settings', s)).data, { providers: ['google'], two_step_roles: ['admin_hr'], enforced: false })
    assert.equal((await call('GET', '/branding', { token: token.budi })).data.email_sender_name, 'Svana Nusantara')
    assert.equal((await call('PUT', '/branding', { ...s, json: { logo_url: 'javascript:alert(1)', primary_color: 'biru', custom_domain: '', email_sender_name: 'HR' } })).status, 422)
    await call('PUT', '/branding', { ...s, json: { logo_url: 'https://svana.id/logo.png', primary_color: '#1E7A4C', custom_domain: 'hr.svana.id', email_sender_name: 'HR Svana' } })
    assert.equal((await call('GET', '/branding', { token: token.budi })).data.primary_color, '#1e7a4c')
    const list = (await call('GET', '/integrations', s)).data.data
    assert.equal(list.length, 7)
    assert.ok(list.every((i: Data) => i.status === 'putus'))
    assert.equal((await call('PATCH', '/integrations/bank', { ...s, json: { active: true } })).data.error.code, 'integrasi_belum_tersedia')
    assert.equal((await call('PATCH', '/integrations/bank', { ...s, json: { active: false } })).status, 200)
  })

  await t.test('kunci API berscope', async () => {
    const s = { token: token.sari }
    assert.equal((await call('POST', '/developer/keys', { ...s, json: { name: 'x', scopes: ['admin.all'] } })).status, 422)
    const created = await call('POST', '/developer/keys', { ...s, json: { name: 'Sistem akuntansi', scopes: ['employees.read'] } })
    const secret = created.data.secret as string
    assert.match(secret, /^sv_/)
    assert.equal(created.data.key.prefix, secret.slice(0, 10))
    assert.equal((await env.DB.prepare('SELECT COUNT(*) n FROM api_keys WHERE key_hash = ?').bind(secret).first())!.n, 0, 'rahasia tidak disimpan mentah')
    assert.equal((await call('GET', '/employees', { token: secret })).data.data.length, 3)
    assert.equal((await call('GET', '/attendance', { token: secret })).data.error.code, 'di_luar_cakupan_kunci')
    assert.equal((await call('POST', '/org-units', { token: secret, json: { name: 'Baru' } })).status, 403)
    assert.ok((await call('GET', '/developer', s)).data.keys[0].last_used_at)
    await call('DELETE', `/developer/keys/${created.data.key.id}`, s)
    assert.equal((await call('GET', '/employees', { token: secret })).status, 401)
  })

  await t.test('webhook bertanda tangan', async () => {
    const s = { token: token.sari }
    for (const url of ['http://contoh.id/hook', 'https://localhost/hook', 'https://10.0.0.1/hook', 'https://[::1]/hook']) {
      assert.equal((await call('POST', '/developer/webhooks', { ...s, json: { url, events: ['employee.updated'] } })).status, 422, url)
    }
    const hook = await call('POST', '/developer/webhooks', { ...s, json: { url: 'https://hooks.contoh.id/hris', events: ['employee.updated'] } })
    assert.equal(hook.status, 201)
    const calls: { url: string; init: RequestInit }[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response('ok', { status: 200, statusText: 'OK' }) }) as typeof fetch
    try {
      assert.equal((await call('POST', `/developer/webhooks/${hook.data.id}/test`, s)).data.last_status, '200 OK')
      await call('PATCH', `/employees/${id.budi}`, { ...s, json: { phone_wa: '082222222222' } })
      assert.equal(calls.length, 2)
      const sent = calls[1]
      const bodyText = String(sent.init.body)
      assert.equal(JSON.parse(bodyText).event, 'employee.updated')
      assert.deepEqual(JSON.parse(bodyText).data, { employee_id: id.budi })
      const headers = sent.init.headers as Record<string, string>
      assert.equal(headers['X-Svana-Signature'], `sha256=${await hmac(bodyText, hook.data.secret)}`)
      await call('PATCH', `/developer/webhooks/${hook.data.id}`, { ...s, json: { active: false } })
      await call('PATCH', `/employees/${id.budi}`, { ...s, json: { phone_wa: '083333333333' } })
      assert.equal(calls.length, 2, 'webhook nonaktif tidak dikirimi')
    } finally {
      globalThis.fetch = original
    }
    assert.equal((await call('GET', '/developer', s)).data.hooks[0].active, false)
  })
})
