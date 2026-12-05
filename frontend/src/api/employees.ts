import {directory,employeeEntity} from '../mocks/enterprise-directory'
import { contracts, employees, positions, units } from '../mocks/data'
import type { Employee, ID, List, Money, OrgUnit, Position } from '../types'
import { endpoint, list, params } from './client'

export interface EmployeeFilters {
  search?: string; org_unit_id?: string; status?: string; employment_type?: string; entity_id?: string; per_page?:number; page?: number;
}

export type EmployeeInput = Pick<Employee, 'employee_no' | 'full_name' | 'email' | 'phone_wa' |
  'gender' | 'birth_date' | 'join_date' | 'status' | 'employment_type' |
  'org_unit_id' | 'position_id' | 'work_location_id' | 'ptkp_status'> & {
  // Diterima POST/PATCH /employees (KONTRAK_FASE_1). Kosong = tidak diubah.
  nik?: string; npwp?: string; bank_name?: string | null; bank_account?: string; manager_id?: ID | null; project_id?: ID | null;
}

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

export function createUnit(body: { name: string; parent_id?: ID | null }) {
  return endpoint<OrgUnit>('/org-units', () => {
    const unit: OrgUnit = { id: crypto.randomUUID(), name: body.name, parent_id: body.parent_id ?? null, head_employee_id: null }
    units.push(unit)
    return unit
  }, 'POST', body)
}

export function createPosition(body: { name: string; org_unit_id: ID; grade?: string }) {
  return endpoint<Position>('/positions', () => {
    const position: Position = { id: crypto.randomUUID(), name: body.name, org_unit_id: body.org_unit_id, grade: body.grade || null }
    positions.push(position)
    return position
  }, 'POST', body)
}

/** Gaji pokok, tunjangan, dan potongan tetap per karyawan. Tanpa ini payroll menghasilkan Rp0. */
export interface PayItem { component_id: ID; name: string; kind: 'pendapatan' | 'potongan'; amount: Money }
const payItems: Record<ID, PayItem[]> = {}
export const getPayItems = (id: ID) => endpoint<List<PayItem>>(`/employees/${id}/pay-items`, () => list(payItems[id] ?? []))
export function savePayItems(id: ID, items: { component_id: ID; amount: Money }[]) {
  return endpoint<{ saved: number }>(`/employees/${id}/pay-items`, () => {
    payItems[id] = items.filter((item) => item.amount > 0).map((item) => ({ ...item, name: '', kind: 'pendapatan' as const }))
    return { saved: items.length }
  }, 'PUT', { items })
}
