import { endpoint } from './client'
import { getFeatures } from './features'
import { volunteers, activityPayments, donorReports } from '../mocks/phase3'
import type { Volunteer, ActivityPay } from '../types/draft/phase3'
async function enabled() {
  if (!(await getFeatures()).nonprofit_mode) throw new Error('Mode nirlaba belum diaktifkan.')
}
export const getNonprofit = () =>
  endpoint('/nonprofit/workspace', async () => {
    await enabled()
    return structuredClone({ volunteers, payments: activityPayments, reports: donorReports })
  })
export const saveVolunteer = (input: Omit<Volunteer, 'id'>, id?: string) =>
  endpoint(
    '/volunteers' + (id ? '/' + id : ''),
    async () => {
      await enabled()
      const row = { ...input, id: id ?? crypto.randomUUID() }
      const index = volunteers.findIndex((v) => v.id === id)
      if (id && index < 0) throw new Error('Relawan tidak ditemukan.')
      if (index < 0) volunteers.unshift(row)
      else volunteers[index] = row
      return row
    },
    id ? 'PATCH' : 'POST',
    input,
  )
export const addActivityPay = (input: Omit<ActivityPay, 'id' | 'status'>) =>
  endpoint(
    '/activity-pay',
    async () => {
      await enabled()
      if (!volunteers.some((v) => v.id === input.person_id && v.active))
        throw new Error('Pilih relawan aktif.')
      const row = { ...input, id: crypto.randomUUID(), status: 'diajukan' }
      activityPayments.unshift(row)
      return row
    },
    'POST',
    input,
  )
