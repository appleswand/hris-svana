import { employees, uuid } from './data'
import type { Employee } from '../types'

let additional: Employee[] | undefined
const originalSize = employees.length
export function directory() {
  additional ??= Array.from({ length: 5000 - originalSize }, (_, index) => {
    const number = originalSize + index + 1
    return {
      ...employees[index % originalSize],
      id: uuid(10000 + number),
      full_name: 'Pegawai Demo ' + number,
      employee_no: 'SV-DEMO-' + number,
      email: 'demo' + number + '@example.test',
    }
  })
  return [...employees, ...additional]
}
export function employeeEntity(person: Employee) {
  const number = Number(person.employee_no.replace('SV-DEMO-', ''))
  return number > 3200 ? 'mitra' : 'pusat'
}
