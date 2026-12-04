import { endpoint } from './client'
import type { FeatureFlags } from '../types/draft/phase3'
export const getFeatures = () =>
  endpoint<FeatureFlags>('/features', () => ({
    wallet_enabled: import.meta.env.VITE_WALLET_ENABLED === 'true',
    nonprofit_mode: import.meta.env.VITE_NONPROFIT_MODE === 'true',
  }))
