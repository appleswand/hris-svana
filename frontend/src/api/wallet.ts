import { accounts, wallet } from '../mocks/phase3'
import { endpoint } from './client'
import type { Donation } from '../types/draft/phase3'
import { getFeatures } from './features'
async function account(id: string) {
  if (!id || !(await getFeatures()).wallet_enabled) throw new Error('Dompet belum diaktifkan.')
  if (!accounts.has(id)) accounts.set(id, { wallet: { ...wallet }, requests: [], donations: [], quotes: [] })
  return accounts.get(id)!
}
export const getWallet = (id: string) =>
  endpoint('/wallet', async () => {
    const a = await account(id)
    return structuredClone({
      wallet: a.wallet,
      requests: a.requests,
      donations: a.donations,
      partners: ['Mitra Sosial Demo', 'Yayasan Pendidikan Demo'],
    })
  })
export const quoteEwa = (id: string, amount: number) =>
  endpoint(
    '/wallet/ewa/quotes',
    async () => {
      const a = await account(id)
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > a.wallet.ewa_available)
        throw new Error('Nominal melebihi saldo tersedia atau tidak valid.')
      const quote = {
        id: crypto.randomUUID(),
        amount,
        fee: 2500,
        expires_at: new Date(Date.now() + 300000).toISOString(),
      }
      a.quotes.push(quote)
      return quote
    },
    'POST',
    { amount },
  )
export const confirmEwa = (id: string, quote_id: string) =>
  endpoint(
    '/wallet/ewa/requests',
    async () => {
      const a = await account(id)
      const index = a.quotes.findIndex((q) => q.id === quote_id),
        q = a.quotes[index]
      if (!q || Date.parse(q.expires_at) <= Date.now() || q.amount > a.wallet.ewa_available)
        throw new Error('Penawaran sudah tidak tersedia. Minta rincian biaya baru.')
      a.quotes.splice(index, 1)
      a.wallet.ewa_available -= q.amount
      const row = { id: crypto.randomUUID(), amount: q.amount, fee: q.fee, status: 'diajukan' }
      a.requests.unshift(row)
      return row
    },
    'POST',
    { quote_id },
    quote_id,
  )
export const donate = (id: string, input: Pick<Donation, 'kind' | 'partner_name' | 'amount' | 'recurring'>) =>
  endpoint(
    '/wallet/donations',
    async () => {
      const a = await account(id)
      if (!Number.isSafeInteger(input.amount) || input.amount <= 0)
        throw new Error('Masukkan nominal positif.')
      const row = {
        ...input,
        id: crypto.randomUUID(),
        receipt_url: URL.createObjectURL(
          new Blob(
            [
              'Bukti setor demo\n' +
                input.kind +
                ' · ' +
                input.partner_name +
                '\nRp' +
                input.amount.toLocaleString('id-ID'),
            ],
            { type: 'text/plain;charset=utf-8' },
          ),
        ),
      }
      a.donations.unshift(row)
      return row
    },
    'POST',
    input,
  )
