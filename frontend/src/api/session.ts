import { company, employees, uuid } from '../mocks/data'
import type { Me, Role } from '../types'
import { endpoint } from './client'

export const roles: Record<Role, string> = {
  karyawan: 'Karyawan', manajer: 'Manajer', admin_hr: 'Admin HR', owner: 'Pemilik',
}

const demoProfiles: Record<Role, number> = { karyawan: 0, manajer: 1, admin_hr: 2, owner: 3 }

export function getMe() {
  return endpoint<Me>('/me', () => {
    const role = localStorage.getItem('hris_token')?.replace(/^demo:/, '') as Role
    if (!Object.hasOwn(demoProfiles, role)) throw new Error('Silakan masuk untuk melanjutkan.')
    const employee = employees[demoProfiles[role]]
    return { user_id: uuid(900 + demoProfiles[role]), employee_id: employee.id, full_name: employee.full_name, role, company: { ...company } }
  })
}
