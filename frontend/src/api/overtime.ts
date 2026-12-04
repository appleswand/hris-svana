import type { List } from '../types'
import type { WeeklyOvertime } from '../types/draft'
import { employee } from '../mocks/phase2'
import { endpoint, list, params } from './client'

// TODO kontrak: total mingguan dihitung dan dikirim oleh backend.
export const getWeeklyOvertime = (from: string, employee_id: string, scope: 'admin' | 'team') =>
  endpoint<List<WeeklyOvertime>>('/draft/overtime/weekly' + params({ from, employee_id, scope }), () => {
    const rows: WeeklyOvertime[] = [{ employee_id: employee, week_start: '2026-11-30', hours: 2 }]
    return list(
      rows.filter(
        (row) =>
          scope === 'admin' &&
          (!from || row.week_start === from) &&
          (!employee_id || employee_id === row.employee_id),
      ),
    )
  })
