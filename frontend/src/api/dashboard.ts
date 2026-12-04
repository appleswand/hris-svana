import type { DashboardSummary } from '../types'
import { payroll } from '../mocks/data'
import { endpoint } from './client'

export const getDashboard = () => endpoint<DashboardSummary>('/dashboard/summary', () => ({
  headcount: 25, present_today: 23, late_today: 1, on_leave_today: 1,
  pending_approvals: 2, contracts_expiring_60d: 2, current_payroll: payroll[0],
}))

export interface AttendanceTrendPoint {
  date: string
  present: number
}

export async function getAttendanceTrend(): Promise<AttendanceTrendPoint[]> {
  const { attendanceTrend } = await import('../mocks/attendance-trend')
  return endpoint('/dashboard/attendance-trend', () => attendanceTrend.map((present, index) => ({
    date: index < 25 ? `2026-11-${String(index + 5).padStart(2, '0')}` : index === 25 ? '2026-11-30' : `2026-12-0${index - 25}`,
    present,
  }))) // TODO kontrak
}
