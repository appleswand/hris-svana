import { leaves, leaveTypes, leaveBalances, stamp } from '../mocks/data'
import type { LeaveRequest } from '../types'
import { endpoint, list, params } from './client'

export const getLeaveTypes = () => endpoint('/leave-types', () => list(leaveTypes))
export const createLeaveType = (input: { name: string; paid: boolean; requires_attachment?: boolean; annual_quota?: number | null }) =>
  endpoint('/leave-types', () => {
    const type = { id: crypto.randomUUID(), ...input, requires_attachment: !!input.requires_attachment }
    leaveTypes.push(type)
    return type
  }, 'POST', input)
export const getBalances = (employee_id: string) =>
  endpoint(`/leave-balances${params({ employee_id })}`, () => list(leaveBalances.filter((item) => item.employee_id === employee_id)))
export const getLeaves = (filters: { employee_id?: string; status?: string; page?:number; per_page?:number } = {}) =>
  endpoint(`/leave-requests${params(filters)}`, () => list(leaves.filter((item) =>
    (!filters.employee_id || item.employee_id === filters.employee_id) && (!filters.status || item.status === filters.status),
  ),filters.page,filters.per_page))

export type LeaveInput = Pick<LeaveRequest, 'leave_type_id' | 'start_date' | 'end_date' | 'reason'>
export function createLeave(input: LeaveInput, employeeId: string, attachment?: File) {
  const body = new FormData()
  Object.entries(input).forEach(([key, value]) => body.append(key, value))
  if (attachment) body.append('attachment', attachment)
  return endpoint('/leave-requests', () => {
    const request: LeaveRequest = {
      ...input, id: crypto.randomUUID(), employee_id: employeeId, days: 1, attachment_url: null,
      status: 'menunggu', approver_id: null, decided_at: null, note: null,
    }
    leaves.unshift(request)
    return request
  }, 'POST', body)
}

const decisions = { approve: 'disetujui', reject: 'ditolak', cancel: 'dibatalkan' } as const
export const decideLeave = (id: string, action: keyof typeof decisions, userId: string, note?: string) =>
  endpoint(`/leave-requests/${id}/${action}`, () => {
    const request = leaves.find((item) => item.id === id && item.status === 'menunggu')
    if (!request) throw new Error('Pengajuan sudah diproses atau tidak ditemukan.')
    return Object.assign(request, { status: decisions[action], approver_id: action === 'cancel' ? null : userId, decided_at: stamp, note: note || null })
  }, 'POST', note ? { note } : undefined) // TODO kontrak
