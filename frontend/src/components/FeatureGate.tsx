import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate } from 'react-router-dom'
import { getFeatures } from '../api/features'
import { useSession } from './session'
import { Data } from './ui'
import type { FeatureFlags } from '../types/draft/phase3'
export function useFeatures() {
  const me = useSession()
  return useQuery({ queryKey: ['features', me.company.id, me.role], queryFn: getFeatures })
}
export function FeatureGate({
  flag,
  home,
  children,
}: {
  flag: keyof FeatureFlags
  home: string
  children: ReactNode
}) {
  const q = useFeatures()
  return <Data query={q}>{(flags) => (flags[flag] ? children : <Navigate replace to={home} />)}</Data>
}
