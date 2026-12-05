import type { ID, OrgType, Role } from '../types'
import { collectPages, endpoint, request, useMock } from './client'
import { employees, uuid } from '../mocks/data'

export interface Account {
  id: ID; employee_id: ID | null; role: Role; full_name: string; active: number | boolean;
  login: string | null; must_change_password: number | boolean; has_password: number | boolean; last_seen_at: string | null;
}
export interface TemporaryPassword { user_id: ID; login: string; temporary_password: string }

const mockAccounts: Account[] = employees.slice(0, 4).map((employee, index) => ({
  id: uuid(900 + index), employee_id: employee.id, role: (['karyawan', 'manajer', 'admin_hr', 'owner'] as Role[])[index],
  full_name: employee.full_name, active: 1, login: index === 3 ? 'pemilik@contoh.id' : null,
  must_change_password: 0, has_password: index === 3 ? 1 : 0, last_seen_at: null,
}))
const demoPassword = () => 'Demo' + Math.random().toString(36).slice(2, 10)

/** Pendaftaran mandiri (mode langganan). Server menolak bila pendaftaran tidak dibuka. */
export function signupCompany(body: { company_name: string; owner_name: string; org_type: OrgType; owner_login: string; owner_password: string }) {
  if (useMock) return Promise.resolve({ token: 'demo:owner' })
  localStorage.removeItem('hris_token')
  return request<{ token: string }>('/signup', 'POST', body)
}

/** Masuk dengan email/nomor WhatsApp + kata sandi. Mengembalikan token sesi. */
export function loginWithPassword(login: string, password: string) {
  if (useMock) return Promise.resolve({ token: 'demo:admin_hr', must_change_password: false })
  localStorage.removeItem('hris_token')
  return request<{ token: string; must_change_password: boolean }>('/auth/login', 'POST', { login, password })
}

export function changePassword(body: { current_password?: string; new_password: string; login?: string }) {
  return endpoint<{ ok: true }>('/auth/password', () => ({ ok: true as const }), 'POST', body)
}

export function logoutSession() {
  return useMock ? Promise.resolve() : request<void>('/auth/logout', 'POST').catch(() => undefined)
}

export const getAccounts = () => collectPages<Account>('/users', () => mockAccounts)

export function createAccount(body: { role: Role; employee_id?: ID; full_name?: string; login: string }) {
  return endpoint<TemporaryPassword>('/users', () => {
    const employee = employees.find((item) => item.id === body.employee_id)
    const account: Account = { id: uuid(950 + mockAccounts.length), employee_id: body.employee_id ?? null, role: body.role,
      full_name: body.full_name || employee?.full_name || 'Pengguna', active: 1, login: body.login.trim().toLowerCase(),
      must_change_password: 1, has_password: 1, last_seen_at: null }
    mockAccounts.push(account)
    return { user_id: account.id, login: account.login!, temporary_password: demoPassword() }
  }, 'POST', body)
}

export function updateAccount(id: ID, body: { role?: Role; active?: boolean; login?: string }) {
  return endpoint<Account>(`/users/${id}`, () => {
    const account = mockAccounts.find((item) => item.id === id)!
    Object.assign(account, body.active === undefined ? {} : { active: body.active ? 1 : 0 }, body.role ? { role: body.role } : {}, body.login ? { login: body.login } : {})
    return account
  }, 'PATCH', body)
}

export function resetPassword(id: ID) {
  return endpoint<TemporaryPassword>(`/users/${id}/password-reset`, () => {
    const account = mockAccounts.find((item) => item.id === id)!
    account.must_change_password = 1
    return { user_id: id, login: account.login ?? '', temporary_password: demoPassword() }
  }, 'POST')
}
