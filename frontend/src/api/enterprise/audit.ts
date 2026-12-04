import { endpoint, list, params } from '../client'
import * as db from '../../mocks/enterprise'

export interface AuditFilters {
  actor?: string
  action?: string
  entity?: string
  from?: string
  to?: string
  entity_id?: string
}
export function getAudit(filters: AuditFilters, page: number) {
  return endpoint(
    '/audit-logs' + params({ ...filters, page, per_page: 100 }),
    () =>
      list(
        db.audit.filter(
          (row) =>
            (!filters.actor ||
              row.actor_name
                .toLowerCase()
                .includes(filters.actor.toLowerCase())) &&
            (!filters.entity || row.entity.includes(filters.entity)) &&
            (!filters.action || row.action === filters.action) &&
            (!filters.entity_id ||
              filters.entity_id === 'all' ||
              row.organization_id === filters.entity_id) &&
            (!filters.from || row.at.slice(0, 10) >= filters.from) &&
            (!filters.to || row.at.slice(0, 10) <= filters.to),
        ),
        page,
        100,
      ),
  )
}
