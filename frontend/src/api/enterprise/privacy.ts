import { endpoint, list, params } from '../client'
import * as db from '../../mocks/enterprise'
import type { DataSubjectRequest } from '../../types/draft/enterprise'

export const privacy = (employee?: string, page = 1) =>
  endpoint(
    (employee ? '/me/privacy' : '/privacy') + params({ page, per_page: 50 }),
    () => ({
      requests: list(
        db.requests.filter((r) => !employee || r.employee_id === employee),
        page,
        50,
      ),
      consents: list(
        db.consents.filter((c) => !employee || c.employee_id === employee),
        page,
        50,
      ),
      retention: employee ? [] : structuredClone(db.retention),
      incidents: list(employee ? [] : db.incidents, page, 50),
    }),
  )
export const submitRequest = (
  employee: string,
  kind: DataSubjectRequest['kind'],
  detail: string,
) =>
  endpoint(
    '/me/privacy/requests',
    () => {
      db.requests.unshift({
        id: crypto.randomUUID(),
        employee_id: employee,
        kind,
        detail,
        status: 'diajukan',
        due_date: '2026-12-18',
        handled_by: null,
      })
      return true
    },
    'POST',
    { kind, detail },
  )
export const handleRequest = (id: string, actor: string) =>
  endpoint(
    '/privacy/requests/' + id,
    () =>
      Object.assign(
        db.requests.find((x) => x.id === id)!,
        { status: 'ditangani', handled_by: actor },
      ),
    'PATCH',
    { status: 'ditangani' },
  )
export const saveRetention = (category: string, years: number) =>
  endpoint(
    '/privacy/retention',
    () =>
      Object.assign(
        db.retention.find((x) => x.data_category === category)!,
        { keep_years: years },
      ),
    'PUT',
    { data_category: category, keep_years: years },
  )
export const incident = (severity: string) =>
  endpoint(
    '/privacy/incidents',
    () =>
      db.incidents.unshift({
        id: crypto.randomUUID(),
        severity,
        status: 'tercatat',
        detected_at: new Date().toISOString(),
        notified_at: null,
      }),
    'POST',
    { severity },
  )
