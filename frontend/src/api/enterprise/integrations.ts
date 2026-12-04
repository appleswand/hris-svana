import { collectPages, endpoint } from '../client'
import * as db from '../../mocks/enterprise'

export const integrations = () =>
  collectPages('/integrations', () => db.integrations.map((x) => ({ ...x })))
export const connect = (id: string, active: boolean) =>
  endpoint(
    '/integrations/' + id,
    () =>
      Object.assign(
        db.integrations.find((x) => x.id === id)!,
        {
          status: active ? 'tersambung' : 'putus',
          error_message: null,
          last_sync_at: active ? new Date().toISOString() : null,
        },
      ),
    'PATCH',
    { active },
  )
