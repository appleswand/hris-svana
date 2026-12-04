import { endpoint } from '../client'
import * as db from '../../mocks/enterprise'
import type { SsoSettings } from '../../types/draft/enterprise'

export const getSso = () =>
  endpoint('/sso/settings', () => structuredClone(db.sso))
export const setSso = (data: SsoSettings) =>
  endpoint('/sso/settings', () => Object.assign(db.sso, data), 'PUT', data)
