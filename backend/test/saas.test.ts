// Mode langganan: pendaftaran mandiri, batas paket, isolasi data antarpelanggan, pengelolaan paket.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { client, testEnv, type Data } from './helpers.ts'

const employee = (no: string, ids: Data) => ({ employee_no: no, full_name: `Karyawan ${no}`, gender: 'L', birth_date: '1990-01-01', join_date: '2024-01-01',
  employment_type: 'PKWTT', org_unit_id: ids.unit, position_id: ids.position, work_location_id: ids.location })

async function structure(call: ReturnType<typeof client>, token: string) {
  const o = { token }
  const unit = (await call('POST', '/org-units', { ...o, json: { name: 'Umum' } })).data.id
  const position = (await call('POST', '/positions', { ...o, json: { name: 'Staf', org_unit_id: unit } })).data.id
  const location = (await call('POST', '/locations', { ...o, json: { name: 'Kantor', address: 'Sidoarjo', lat: -7.4, lng: 112.7, radius_m: 80 } })).data.id
  return { unit, position, location }
}

test('pendaftaran mandiri mati bawaan', async () => {
  const call = client(worker, testEnv())
  assert.equal((await call('POST', '/signup', { json: { company_name: 'A', owner_name: 'B', owner_login: 'a@b.id', owner_password: 'SandiKuat#2026' } })).status, 404)
  assert.equal((await call('GET', '/platform/companies')).status, 401)
})

test('langganan: daftar, batas paket, isolasi, habis masa', async () => {
  const env = { ...testEnv(), SIGNUP_ENABLED: '1', SIGNUP_MAX_EMPLOYEES: '2', PLATFORM_TOKEN: 'platform-rahasia' }
  const call = client(worker, env)
  const signup = (name: string, login: string, ip: string) => call('POST', '/signup', { headers: { 'CF-Connecting-IP': ip },
    json: { company_name: name, owner_name: `Pemilik ${name}`, owner_login: login, owner_password: 'SandiKuat#2026', org_type: 'koperasi' } })
  assert.equal((await call('POST', '/signup', { json: { company_name: 'Tanpa sandi', owner_name: 'X' } })).status, 422)
  const a = await signup('Koperasi Maju', 'maju@contoh.id', '1.1.1.1')
  assert.equal(a.status, 201)
  const b = await signup('CV Lain', 'lain@contoh.id', '2.2.2.2')
  assert.equal((await signup('CV Sama', 'maju@contoh.id', '3.3.3.3')).status, 409) // login sudah dipakai
  for (const n of [1, 2]) await signup(`Spam ${n}`, `spam${n}@contoh.id`, '9.9.9.9')
  assert.equal((await signup('Spam 3', 'spam3@contoh.id', '9.9.9.9')).status, 201)
  assert.equal((await signup('Spam 4', 'spam4@contoh.id', '9.9.9.9')).status, 429)

  const me = (await call('GET', '/me', { token: a.data.token })).data.company
  assert.equal(me.plan, 'uji_coba')
  assert.equal(me.max_employees, 2)
  assert.equal(me.org_type, 'koperasi')

  const ids = await structure(call, a.data.token)
  const first = (await call('POST', '/employees', { token: a.data.token, json: employee('A-1', ids) })).data
  assert.equal((await call('POST', '/employees', { token: a.data.token, json: employee('A-2', ids) })).status, 201)
  const over = await call('POST', '/employees', { token: a.data.token, json: employee('A-3', ids) })
  assert.equal(over.status, 402)
  assert.equal(over.data.error.code, 'batas_paket')

  // Pelanggan lain tidak bisa melihat atau mengubah data pelanggan A.
  const other = { token: b.data.token }
  assert.equal((await call('GET', `/employees/${first.id}`, other)).status, 404)
  assert.equal((await call('PATCH', `/employees/${first.id}`, { ...other, json: { full_name: 'Diubah' } })).status, 404)
  assert.equal((await call('GET', '/employees', other)).data.data.length, 0)
  assert.equal((await call('GET', '/org-units', other)).data.data.length, 0)

  // Operator platform menaikkan paket, lalu menghentikan.
  const p = { headers: { Authorization: 'Bearer platform-rahasia' } }
  assert.equal((await call('GET', '/platform/companies', { headers: { Authorization: 'Bearer salah' } })).status, 401)
  const companies = (await call('GET', '/platform/companies', p)).data.data
  const row = companies.find((x: Data) => x.name === 'Koperasi Maju')
  assert.equal(row.active_employees, 2)
  assert.equal(row.owner_login, 'maju@contoh.id')
  assert.equal((await call('PATCH', `/platform/companies/${row.id}`, { ...p, json: { plan: 'aktif', max_employees: 50, plan_until: '2099-12-31' } })).status, 200)
  assert.equal((await call('POST', '/employees', { token: a.data.token, json: employee('A-3', ids) })).status, 201)
  assert.equal((await call('PATCH', `/platform/companies/${row.id}`, { ...p, json: { plan: 'gratis' } })).status, 422)
  await call('PATCH', `/platform/companies/${row.id}`, { ...p, json: { plan_until: '2020-01-01' } })
  const blocked = await call('POST', '/employees', { token: a.data.token, json: employee('A-4', ids) })
  assert.equal(blocked.status, 402)
  assert.equal(blocked.data.error.code, 'langganan_habis')
  assert.equal((await call('GET', '/employees', { token: a.data.token })).data.data.length, 3) // data tetap bisa dibaca
  assert.equal((await call('POST', '/org-units', { ...other, json: { name: 'Tetap jalan' } })).status, 201) // pelanggan lain tidak terdampak
})
