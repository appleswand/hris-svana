import { z } from 'zod'
import { endpoint, useMock } from './client'
import { getLocations } from './schedule'
import { getEmployees, getPositions, getUnits, saveEmployee, type EmployeeInput } from './employees'

const schema = z.object({
  employee_no: z.string().min(1), full_name: z.string().min(1), email: z.union([z.email(), z.literal('')]),
  phone_wa: z.string(), gender: z.enum(['L', 'P']), birth_date: z.iso.date(), join_date: z.iso.date(),
  status: z.enum(['aktif','cuti','resign','phk']), employment_type: z.enum(['PKWTT','PKWT','harian','magang','relawan']),
  org_unit_id: z.string().min(1), position_id: z.string().min(1), work_location_id: z.string().min(1), ptkp_status: z.string().min(1),
})
export const importColumns = Object.keys(schema.shape)

export async function validateImportRows(rows: unknown[][]) {
  if (!rows.length) throw new Error('Lembar Excel kosong.')
  const headers = rows[0].map((value) => String(value ?? '').trim())
  const missing = importColumns.filter((key) => !headers.includes(key))
  if (missing.length) throw new Error(`Kolom wajib tidak ditemukan: ${missing.join(', ')}.`)
  const [units, positions, locations, employees] = await Promise.all([getUnits(), getPositions(), getLocations(), getEmployees()])
  const used = new Set(employees.data.map((person) => person.employee_no))
  return rows.slice(1).map((cells, index) => {
    const input: Record<string, string> = {}
    for (const [column, key] of headers.entries()) {
      const cell = cells[column]
      input[key] = cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? '').trim()
    }
    const parsed = schema.safeParse(input)
    const issues = parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join('.')}: nilai kosong atau tidak sesuai format`)
    if (used.has(input.employee_no)) issues.push('Nomor karyawan sudah ada')
    if (!units.data.some((item) => item.id === input.org_unit_id)) issues.push('Unit kerja tidak ditemukan')
    if (!positions.data.some((item) => item.id === input.position_id && item.org_unit_id === input.org_unit_id)) issues.push('Jabatan tidak sesuai unit')
    if (!locations.data.some((item) => item.id === input.work_location_id)) issues.push('Lokasi kerja tidak ditemukan')
    used.add(input.employee_no)
    return {
      row: index + 2, employee_no: input.employee_no, name: input.full_name, issues,
      input: parsed.success ? { ...parsed.data, email: parsed.data.email || null } : undefined,
    }
  })
}

export async function previewEmployeeImport(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) throw new Error('Pilih berkas .xlsx dengan ukuran maksimal 5 MB.')
  const { readSheet } = await import('read-excel-file/browser')
  return validateImportRows(await readSheet(file, 1))
}

export async function importEmployees(file: File, inputs: EmployeeInput[]) {
  if (useMock) {
    if (!inputs.length) throw new Error('Tidak ada baris yang dapat diimpor.')
    await Promise.all(inputs.map((input) => saveEmployee(input)))
    return
  }
  const body = new FormData()
  body.append('file', file)
  await endpoint('/employees/import', () => undefined, 'POST', body)
}
