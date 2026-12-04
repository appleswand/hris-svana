// Uji masuk dengan email/nomor + kata sandi, kunci sementara, ganti kata sandi wajib, dan kelola akun.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hashPassword, verifyPassword } from '../src/crypto.ts'
import worker from '../src/index.ts'
import { normalizeLogin } from '../src/routes/auth.ts'
import { client, testEnv } from './helpers.ts'

const env = testEnv()
const call = client(worker, env)

test('aturan akun', async () => {
  assert.equal(normalizeLogin(' Budi@Contoh.ID '), 'budi@contoh.id')
  assert.equal(normalizeLogin('0812-3456-7890'), '6281234567890')
  assert.equal(normalizeLogin('+62 812 3456 7890'), '6281234567890')
  assert.equal(normalizeLogin('abc'), null)
  const hash = await hashPassword('rahasia123')
  assert.match(hash, /^pbkdf2\$100000\$/)
  assert.equal(await verifyPassword('rahasia123', hash), true)
  assert.equal(await verifyPassword('rahasia124', hash), false)
})

test('alur akun', async (t) => {
  let owner = ''
  let budiId = ''
  let budiUser = ''
  let temp = ''

  await t.test('penyiapan dengan email Pemilik', async () => {
    const bad = await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Svana', owner_name: 'Pemilik', owner_login: 'pemilik@svana.id', owner_password: 'pendek' } })
    assert.equal(bad.status, 422)
    const setup = await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Svana', owner_name: 'Pemilik', owner_login: 'Pemilik@Svana.id', owner_password: 'kataSandiKuat1' } })
    assert.equal(setup.status, 201)
    const login = await call('POST', '/auth/login', { json: { login: 'pemilik@svana.id', password: 'kataSandiKuat1' } })
    assert.equal(login.status, 200)
    assert.match(login.data.token, /^hris_/)
    owner = login.data.token
    const me = (await call('GET', '/me', { token: owner })).data
    assert.equal(me.login, 'pemilik@svana.id')
    assert.equal(me.must_change_password, false)
  })

  await t.test('akun karyawan dengan kata sandi sementara', async () => {
    const o = { token: owner }
    const unit = (await call('POST', '/org-units', { ...o, json: { name: 'Umum' } })).data.id
    const pos = (await call('POST', '/positions', { ...o, json: { name: 'Staf', org_unit_id: unit } })).data.id
    const loc = (await call('POST', '/locations', { ...o, json: { name: 'Kantor', lat: -7.4, lng: 112.7, radius_m: 100 } })).data.id
    budiId = (await call('POST', '/employees', { ...o, json: { employee_no: 'B1', full_name: 'Budi', gender: 'L', birth_date: '1990-01-01', join_date: '2024-01-01',
      employment_type: 'PKWTT', org_unit_id: unit, position_id: pos, work_location_id: loc } })).data.id
    assert.equal((await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: budiId, login: 'bukan-login' } })).status, 422)
    const created = await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: budiId, login: '0812 3456 7890' } })
    assert.equal(created.status, 201)
    assert.equal(created.data.login, '6281234567890')
    assert.equal(created.data.temporary_password.length, 12)
    assert.equal(created.data.token, undefined)
    budiUser = created.data.user_id
    temp = created.data.temporary_password
    assert.equal((await call('POST', '/users', { ...o, json: { role: 'karyawan', full_name: 'Lain', login: '081234567890' } })).data.error.code, 'login_dipakai')
    const list = (await call('GET', '/users', o)).data.data
    assert.equal(list.find((u: { id: string }) => u.id === budiUser).must_change_password, true)
  })

  await t.test('wajib ganti kata sandi sementara', async () => {
    const session = (await call('POST', '/auth/login', { json: { login: '081234567890', password: temp } })).data
    assert.equal(session.must_change_password, true)
    const b = { token: session.token }
    assert.equal((await call('GET', '/leave-types', b)).data.error.code, 'wajib_ganti_kata_sandi')
    assert.equal((await call('GET', '/me', b)).status, 200)
    assert.equal((await call('POST', '/auth/password', { ...b, json: { current_password: 'salah', new_password: 'budiBaru123' } })).status, 422)
    assert.equal((await call('POST', '/auth/password', { ...b, json: { current_password: temp, new_password: 'pendek' } })).status, 422)
    assert.equal((await call('POST', '/auth/password', { ...b, json: { current_password: temp, new_password: 'budiBaru123' } })).data.status, 'diubah')
    assert.equal((await call('GET', '/leave-types', b)).status, 200, 'sesi yang dipakai tetap berlaku')
    assert.equal((await call('POST', '/auth/login', { json: { login: '081234567890', password: temp } })).status, 401)
    assert.equal((await call('POST', '/auth/login', { json: { login: '081234567890', password: 'budiBaru123' } })).status, 200)
  })

  await t.test('kunci sementara setelah 5 kali gagal', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/auth/login', { json: { login: '081234567890', password: 'salah' + i } })).status, 401)
    const locked = await call('POST', '/auth/login', { json: { login: '081234567890', password: 'budiBaru123' } })
    assert.equal(locked.data.error.code, 'terkunci')
    assert.equal((await call('POST', '/auth/login', { json: { login: 'tidakada@contoh.id', password: 'apaSaja123' } })).data.error.code, 'login_gagal', 'pesan sama untuk login tak dikenal')
  })

  await t.test('reset, nonaktif, dan keluar', async () => {
    const o = { token: owner }
    const reset = await call('POST', `/users/${budiUser}/password-reset`, o)
    assert.equal(reset.status, 201)
    const session = (await call('POST', '/auth/login', { json: { login: '081234567890', password: reset.data.temporary_password } })).data
    assert.equal(session.must_change_password, true, 'reset juga membuka kunci')
    assert.equal((await call('PATCH', `/users/${budiUser}`, { ...o, json: { active: false } })).data.active, false)
    assert.equal((await call('GET', '/me', { token: session.token })).status, 401, 'akun nonaktif kehilangan sesi')
    assert.equal((await call('PATCH', `/users/${(await call('GET', '/me', o)).data.user_id}`, { ...o, json: { active: false } })).status, 422, 'tidak bisa menonaktifkan diri sendiri')
    const again = (await call('POST', '/auth/login', { json: { login: 'pemilik@svana.id', password: 'kataSandiKuat1' } })).data.token
    assert.equal((await call('POST', '/auth/logout', { token: again })).data.status, 'keluar')
    assert.equal((await call('GET', '/me', { token: again })).status, 401)
  })

  await t.test('sesi berkedaluwarsa dan akun lama dengan token', async () => {
    await env.DB.prepare("UPDATE api_tokens SET expires_at = '2000-01-01T00:00:00+07:00' WHERE expires_at IS NOT NULL").run()
    assert.equal((await call('GET', '/me', { token: owner })).status, 401)
    const legacy = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'x', owner_name: 'y' } })).status
    assert.equal(legacy, 409)
  })
})
