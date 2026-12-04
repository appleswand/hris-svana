import { endpoint } from '../client'
import * as db from '../../mocks/enterprise'
import type { Webhook } from '../../types/draft/enterprise'

export const developer = () =>
  endpoint('/developer', () => ({
    keys: structuredClone(db.keys),
    hooks: structuredClone(db.hooks),
  }))
export const createKey = (name: string, scopes: string[]) =>
  endpoint(
    '/developer/keys',
    () => {
      const secret = 'sv_' + crypto.randomUUID().replaceAll('-', '')
      db.keys.push({
        id: crypto.randomUUID(),
        name,
        prefix: secret.slice(0, 8),
        scopes,
        created_at: new Date().toISOString(),
        last_used_at: null,
      })
      return { secret }
    },
    'POST',
    { name, scopes },
  )
export const revokeKey = (id: string) =>
  endpoint(
    '/developer/keys/' + id,
    () => {
      const i = db.keys.findIndex((x) => x.id === id)
      if (i >= 0) db.keys.splice(i, 1)
    },
    'DELETE',
  )
export const createHook = (url: string, events: string[]) =>
  endpoint(
    '/developer/webhooks',
    () =>
      db.hooks.push({
        id: crypto.randomUUID(),
        url,
        events,
        active: true,
        last_status: null,
      }),
    'POST',
    { url, events },
  )
export const updateHook = (hook: Webhook, test: boolean) =>
  endpoint(
    '/developer/webhooks/' + hook.id + (test ? '/test' : ''),
    () =>
      Object.assign(
        db.hooks.find((x) => x.id === hook.id)!,
        test ? { last_status: '200 OK' } : { active: !hook.active },
      ),
    test ? 'POST' : 'PATCH',
    test ? {} : { active: !hook.active },
  )
