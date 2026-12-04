import { createContext, useContext } from 'react'
export const EnterpriseContext = createContext({ scope: 'all', language: 'id' })
export function useEnterprise() {
  const { scope, language } = useContext(EnterpriseContext)
  return {
    scope,
    language,
    t: (id: string, en: string) => (language === 'en' ? en : id),
  }
}
export const areas = [
  ['konsolidasi', 'Konsolidasi', 'Consolidation'],
  ['analitik', 'Analitik', 'Analytics'],
  ['integrasi', 'Marketplace integrasi', 'Integrations'],
  ['peran', 'Peran dan izin', 'Roles and permissions'],
  ['audit', 'Log audit', 'Audit log'],
  ['privasi', 'Pusat privasi', 'Privacy center'],
  ['sso', 'Pengaturan SSO', 'SSO settings'],
  ['branding', 'Branding', 'Branding'],
  ['pengembang', 'Pengembang', 'Developer tools'],
]
