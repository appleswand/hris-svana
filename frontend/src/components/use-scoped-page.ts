import { useState } from 'react'
export function useScopedPage(
  ...filters: (string | boolean | undefined)[]
): [number, (page: number) => void] {
  const scope = JSON.stringify(filters)
  const [state, set] = useState({ scope, page: 1 })
  return [
    scope === state.scope ? state.page : 1,
    (page) => set({ scope, page }),
  ]
}
