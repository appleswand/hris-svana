import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Failure } from '../../components/ui'
import { useEnterprise } from '../../components/enterprise-context'
import type { ReactNode } from 'react'
export function useAction() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => client.invalidateQueries({ queryKey: ['enterprise'] }),
  })
}
export function Feedback({ action }: { action: ReturnType<typeof useAction> }) {
  const { t } = useEnterprise()
  if (action.error) return <Failure error={action.error} />
  return (
    <span role="status">
      {action.isPending
        ? t('Memproses…', 'Processing…')
        : action.isSuccess
          ? t('Selesai', 'Done')
          : ''}
    </span>
  )
}
export function Panel({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="panel section stack">
      <h2>{title}</h2>
      {children}
    </section>
  )
}
export function toggle(items: string[], value: string) {
  return items.includes(value)
    ? items.filter((x) => x !== value)
    : [...items, value]
}
