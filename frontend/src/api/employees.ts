import {directory,employeeEntity} from '../mocks/enterprise-directory'
import { contracts, employees, positions, units } from '../mocks/data'
import type { Employee } from '../types'
import { endpoint, list, params } from './client'

export interface EmployeeFilters {
  search?: string; org_unit_id?: string; status?: string; employment_type?: string; entity_id?: string; per_page?:number; page?: number;
}

export type EmployeeInput = Pick<Employee, 'employee_no' | 'full_name' | 'email' | 'phone_wa' |
  'gender' | 'birth_date' | 'join_date' | 'status' | 'employment_type' |
  'org_unit_id' | 'position_id' | 'work_location_id' | 'ptkp_status'>

export function getEmployees(filters: EmployeeFilters = {}) {
  return endpoint(`/employees${params({ ...filters })}`, () => list(directory().filter((employee) =>
    (!filters.entity_id || filters.entity_id==="all" || employeeEntity(employee)===filters.entity_id) &&
    (!filters.search || `${employee.full_name} ${employee.employee_no}`.toLowerCase().includes(filters.search.toLowerCase())) &&
    (!filters.org_unit_id || employee.org_unit_id === filters.org_unit_id) &&
    (!filters.employment_type || employee.employment_type === filters.employment_type) &&
    (!filters.status || employee.status === filters.status),
  ), filters.page,filters.per_page))
}

function findEmployee(id: string) {
  const employee = directory().find((entry) => entry.id === id)
  if (!employee) throw new Error('Karyawan tidak ditemukan.')
  return employee
}

export const getEmployee = (id: string) => endpoint(`/employees/${id}`, () => findEmployee(id))
export const saveEmployee = (input: EmployeeInput, id?: string) => endpoint(
  id ? `/employees/${id}` : '/employees',
  () => {
    if (id) return Object.assign(findEmployee(id), input)
    const employee: Employee = {
      ...input, id: crypto.randomUUID(), photo_url: null, nik_masked: '********',
      npwp_masked: null, manager_id: null, bank_name: null, bank_account_masked: null,
    }
    employees.push(employee)
    return employee
  }, id ? 'PATCH' : 'POST', input,
)

export const getUnits = () => endpoint('/org-units', () => list(units))
export const getPositions = () => endpoint('/positions', () => list(positions))
export const getContracts = (employee_id?: string, expiring_within_days?: number) =>
  endpoint(`/contracts${params({ employee_id, expiring_within_days })}`, () => list(contracts.filter((item) =>
    (!employee_id || item.employee_id === employee_id) &&
    (expiring_within_days === undefined || (item.days_to_end !== null && item.days_to_end <= expiring_within_days)),
  )))

// TODO kontrak
export async function updateProfilePhoto(id: string, photo: File) {
  if (!photo.type.startsWith('image/') || photo.size > 5 * 1024 * 1024) {
    throw new Error('Pilih gambar dengan ukuran maksimal 5 MB.')
  }
  const body = new FormData()
  body.append('photo', photo)
  return endpoint(`/employees/${id}/photo`, () => {
    const employee = findEmployee(id)
    if (employee.photo_url?.startsWith('blob:')) URL.revokeObjectURL(employee.photo_url)
    employee.photo_url = URL.createObjectURL(photo)
    return { ...employee }
  }, 'POST', body)
}
