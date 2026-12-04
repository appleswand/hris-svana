import { attendance, employees, leaves } from '../mocks/data'
import { endpoint, params } from './client'

// TODO kontrak: backend membatasi hasil berdasarkan manajer yang terautentikasi.
export const getTeamOverview = (manager: string, date: string) =>
  endpoint('/draft/team' + params({ date }), () => {
    const members = new Map(employees.filter((p) => p.manager_id === manager).map((p) => [p.id, p.full_name]))
    return {
      attendance: attendance
        .filter((r) => members.has(r.employee_id) && r.date === date)
        .map((r) => ({
          id: r.id,
          name: members.get(r.employee_id)!,
          check_in_at: r.check_in_at,
          status: r.status,
        })),
      leave: leaves
        .filter((r) => members.has(r.employee_id) && r.status === 'disetujui')
        .map((r) => ({
          id: r.id,
          name: members.get(r.employee_id)!,
          start_date: r.start_date,
          end_date: r.end_date,
        })),
    }
  })
