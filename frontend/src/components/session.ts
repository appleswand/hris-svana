import { createContext, useContext } from 'react'
import type { Me } from '../types'

export const SessionContext = createContext<Me | null>(null)
export function useSession() {
  const me = useContext(SessionContext)
  if (!me) throw new Error('Sesi tidak tersedia.')
  return me
}
