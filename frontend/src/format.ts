import { format } from 'date-fns'
import { id } from 'date-fns/locale'
import { useMock } from './api/client'

export const rupiah = (value: number) => `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value)}`
export const date = (value?: string | null) => value ? format(new Date(`${value.slice(0, 10)}T12:00:00`), 'd MMM yyyy', { locale: id }) : '—'
export const periodLabel = (value: string) => format(new Date(`${value}-01T12:00:00`), 'MMMM yyyy', { locale: id })
export const time = (value?: string | null) => value ? `${new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(value))} WIB` : '—'
export const localToday = () => useMock ? '2026-12-04' : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date())
