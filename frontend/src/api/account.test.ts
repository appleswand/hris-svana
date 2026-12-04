import { expect, it } from 'vitest'
import { changePassword, createAccount, getAccounts, loginWithPassword, logoutSession, resetPassword, updateAccount } from './account'

it('menyediakan alur akun versi demo', async () => {
  expect((await loginWithPassword('pemilik@contoh.id', 'rahasia123')).token).toMatch(/^demo:/)
  await expect(changePassword({ new_password: 'rahasia-baru' })).resolves.toEqual({ ok: true })
  await expect(logoutSession()).resolves.toBeUndefined()
  const before = (await getAccounts()).length
  const created = await createAccount({ role: 'admin_hr', full_name: 'Admin Baru', login: 'Admin@Contoh.id' })
  expect(created.login).toBe('admin@contoh.id')
  expect(created.temporary_password.length).toBeGreaterThanOrEqual(8)
  expect(await getAccounts()).toHaveLength(before + 1)
  expect((await updateAccount(created.user_id, { active: false })).active).toBe(0)
  expect((await resetPassword(created.user_id)).login).toBe('admin@contoh.id')
})
