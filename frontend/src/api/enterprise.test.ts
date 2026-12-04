import { expect, it } from 'vitest'
import {
  createKey,
  developer,
  revokeKey,
  getAudit,
  privacy,
  submitRequest,
  summary,
  runSimulation,
  saveSimulation,
  simulations,
} from './enterprise'
import { getEmployees, getEmployee } from './employees'
it('membatasi halaman direktori 5.000 karyawan dan memisahkan entitas', async () => {
  const last = await getEmployees({ page: 50, per_page: 100 })
  expect(last.meta.total).toBe(5000)
  expect(last.data).toHaveLength(100)
  expect((await getEmployee(last.data[99].id)).employee_no).toBe('SV-DEMO-5000')
  expect((await getEmployees({ entity_id: 'mitra' })).meta.total).toBe(1800)
})
it('menggabungkan filter audit sebelum paginasi', async () => {
  const page = await getAudit(
    {
      actor: 'dina',
      action: 'ubah',
      entity_id: 'mitra',
      from: '2026-12-02',
      to: '2026-12-02',
    },
    1,
  )
  expect(page.meta.total).toBeGreaterThan(100)
  expect(
    page.data.every(
      (r) =>
        r.actor_name === 'Dina' &&
        r.action === 'ubah' &&
        r.at.startsWith('2026-12-02'),
    ),
  ).toBe(true)
})
it('hanya mengembalikan rahasia saat pembuatan kunci', async () => {
  const { secret } = await createKey('Uji', ['employees.read'])
  const { keys } = await developer()
  expect(keys[0].prefix).toBe(secret.slice(0, 8))
  expect(JSON.stringify(keys)).not.toContain(secret)
  await revokeKey(keys[0].id)
  expect((await developer()).keys).toHaveLength(0)
})
it('membatasi permintaan pribadi ke pemiliknya', async () => {
  await submitRequest('example', 'koreksi', 'Ubah alamat')
  expect((await privacy('example')).requests.data).toHaveLength(1)
  expect((await privacy('other')).requests.data).toHaveLength(0)
})
it('memisahkan ringkasan, pratinjau dan simulasi tersimpan per entitas', async () => {
  expect((await summary('pusat')).entities).toHaveLength(1)
  const run = await runSimulation('Contoh', [
    { kind: 'kenaikan_umk', value: 5, scope: 'pusat' },
  ])
  expect(await simulations('pusat')).toHaveLength(0)
  await saveSimulation(run)
  expect((await simulations('pusat'))[0].result).toEqual(run.result)
  expect(await simulations('mitra')).toHaveLength(0)
})

import * as enterprise from './enterprise'
it('menyimpan konfigurasi dan membaca kembali data dari masing-masing modul', async () => {
  expect(await enterprise.getEntities()).toHaveLength(2)
  expect((await enterprise.risk('mitra'))[0].factors.length).toBeGreaterThan(0)
  const [provider] = await enterprise.integrations()
  await enterprise.connect(provider.id, false)
  expect((await enterprise.integrations())[0].status).toBe('putus')
  const [role] = await enterprise.getRoles()
  await enterprise.saveRole({
    ...role,
    id: '',
    name: 'Auditor',
    is_system: false,
    permissions: ['audit.read'],
  })
  expect((await enterprise.getRoles()).at(-1)?.permissions).toEqual([
    'audit.read',
  ])
  const sso = { providers: ['Google'], two_step_roles: ['owner'] }
  await enterprise.setSso(sso)
  expect(await enterprise.getSso()).toEqual(sso)
  const brand = {
    ...(await enterprise.getBrand()),
    email_sender_name: 'Group HR',
  }
  await enterprise.setBrand(brand)
  expect(await enterprise.getBrand()).toEqual(brand)
  await enterprise.submitRequest('u1', 'akses', '')
  const request = (await enterprise.privacy('u1')).requests.data[0]
  await enterprise.handleRequest(request.id, 'hr')
  expect((await enterprise.privacy('u1')).requests.data[0].handled_by).toBe(
    'hr',
  )
  await enterprise.saveRetention('Berkas lamaran', 3)
  await enterprise.incident('tinggi')
  expect((await enterprise.privacy()).retention[0].keep_years).toBe(3)
  expect((await enterprise.privacy()).incidents.data[0].severity).toBe('tinggi')
  await enterprise.createHook('https://example.test', ['employee.updated'])
  const [hook] = (await enterprise.developer()).hooks
  await enterprise.updateHook(hook, true)
  await enterprise.updateHook(hook, false)
  expect((await enterprise.developer()).hooks[0]).toMatchObject({
    last_status: '200 OK',
    active: false,
  })
})
