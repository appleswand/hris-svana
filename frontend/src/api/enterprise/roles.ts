import { collectPages, endpoint } from '../client'
import * as db from '../../mocks/enterprise'
import type { RoleDef } from '../../types/draft/enterprise'

export const getRoles = () =>
  collectPages('/role-definitions', () => structuredClone(db.roles))
export const saveRole = (role: RoleDef) =>
  endpoint(
    '/role-definitions' + (role.id ? '/' + role.id : ''),
    () => {
      const index = db.roles.findIndex((r) => r.id === role.id)
      if (index < 0) db.roles.push({ ...role, id: crypto.randomUUID() })
      else db.roles[index] = structuredClone(role)
      return true
    },
    role.id ? 'PUT' : 'POST',
    role,
  )
