import { endpoint } from '../client'
import * as db from '../../mocks/enterprise'
import type { Branding } from '../../types/draft/enterprise'

export const getBrand = () => endpoint('/branding', () => ({ ...db.branding }))
export const setBrand = (data: Branding) =>
  endpoint('/branding', () => Object.assign(db.branding, data), 'PUT', data)
