import { collectPages } from './client'
import { radar } from '../mocks/phase3'
export const getCompliance = () => collectPages('/compliance/items', () => structuredClone(radar))
