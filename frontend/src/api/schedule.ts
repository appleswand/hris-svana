import { locations, schedules, shifts, employees } from '../mocks/data'
import type { ScheduleEntry, Shift, WorkLocation } from '../types'
import { endpoint, list, params } from './client'

export const getLocations = () => endpoint('/locations', () => list(locations))
export const saveLocation = (input: Omit<WorkLocation, 'id'>, id?: string) => endpoint(
  id ? `/locations/${id}` : '/locations', () => {
    const existing = locations.find((item) => item.id === id)
    if (existing) return Object.assign(existing, input)
    const result = { id: crypto.randomUUID(), ...input }
    locations.push(result)
    return result
  }, id ? 'PATCH' : 'POST', input,
)
export const getShifts = () => endpoint('/shifts', () => list(shifts))
export const createShift = (input: Omit<Shift, 'id'>) => endpoint('/shifts', () => {
  const shift = { id: crypto.randomUUID(), ...input }
  shifts.push(shift)
  return shift
}, 'POST', input)

export const getSchedules = (filters: { from?: string; to?: string; org_unit_id?: string } = {}) =>
  endpoint(`/schedules${params(filters)}`, () => list(schedules.filter((item) =>
    (!filters.from || item.date >= filters.from) && (!filters.to || item.date <= filters.to) &&
    (!filters.org_unit_id || employees.some((employee) => employee.id === item.employee_id && employee.org_unit_id === filters.org_unit_id)),
  )))

export const saveSchedule = (entry: ScheduleEntry) => endpoint('/schedules', () => {
  const existing = schedules.find((item) => item.employee_id === entry.employee_id && item.date === entry.date)
  if (existing) Object.assign(existing, entry)
  else schedules.push(entry)
  return entry
}, 'PUT', { entries: [entry] })
