// Absen QR: kunci kiosk hanya bisa mengambil kode; kode berganti dan ditandatangani; masuk lalu pulang.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { client, testEnv } from './helpers.ts'

test('absen QR lewat kiosk', async () => {
  const env = testEnv()
  const call = client(worker, env)
  const owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Svana', owner_name: 'Pemilik' } })).data.token
  const o = { token: owner }
  const unit = (await call('POST', '/org-units', { ...o, json: { name: 'Toko' } })).data.id
  const position = (await call('POST', '/positions', { ...o, json: { name: 'Kasir', org_unit_id: unit } })).data.id
  const location = (await call('POST', '/locations', { ...o, json: { name: 'Toko Wage', address: 'Wage', lat: -7.4, lng: 112.7, radius_m: 50 } })).data.id
  const employee = (await call('POST', '/employees', { ...o, json: { employee_no: 'K-1', full_name: 'Kasir', gender: 'P', birth_date: '2000-01-01', join_date: '2025-01-01',
    employment_type: 'PKWT', org_unit_id: unit, position_id: position, work_location_id: location } })).data.id
  const staff = (await call('POST', '/users', { ...o, json: { role: 'karyawan', employee_id: employee } })).data.token

  const kiosk = (await call('POST', '/developer/keys', { ...o, json: { name: 'Kiosk Toko Wage', scopes: ['kiosk'] } })).data.secret
  assert.equal((await call('GET', '/employees', { token: kiosk })).status, 403)
  const qr = (await call('GET', `/kiosk/code?location_id=${location}`, { token: kiosk })).data
  assert.match(qr.code, new RegExp(`^${location}\\.\\d+\\.[\\w-]{16}$`))
  assert.equal(qr.location_name, 'Toko Wage')

  const forged = qr.code.replace(/.{4}$/, 'AAAA')
  assert.equal((await call('POST', '/attendance/qr', { token: staff, json: { code: forged } })).data.error.code, 'qr_tidak_sah')
  const old = qr.code.replace(/\.(\d+)\./, (_m: string, w: string) => `.${Number(w) - 5}.`)
  assert.equal((await call('POST', '/attendance/qr', { token: staff, json: { code: old } })).data.error.code, 'qr_tidak_sah')

  const checkIn = await call('POST', '/attendance/qr', { token: staff, json: { code: qr.code, lat: -7.4, lng: 112.7 } })
  assert.equal(checkIn.status, 200)
  assert.equal(checkIn.data.check_in_method, 'kiosk')
  assert.deepEqual(checkIn.data.flags, [])
  assert.equal((await call('POST', '/attendance/qr', { token: staff, json: { code: qr.code } })).data.error.code, 'baru_absen')
  const far = await call('POST', '/attendance/qr', { token: staff, json: { code: qr.code, lat: -7.6, lng: 112.7 } })
  assert.equal(far.data.error.code, 'baru_absen')
})
