import { anomalies, components, payroll, payslips, stamp } from '../mocks/data'
import type { PayrollRun } from '../types'
import { download, endpoint, list, params, useMock } from './client'
import { exportCsv } from '../format-csv'

export const getComponents = () => endpoint('/pay-components', () => list(components))
export const getPayroll = () => endpoint('/payroll-runs', () => list(payroll))
export const createPayroll = ({ period, include_thr = false }: { period: string; include_thr?: boolean }) => endpoint('/payroll-runs', () => {
  if (payroll.some((run) => run.period === period)) throw new Error('Periode ini sudah tersedia.')
  const run: PayrollRun = {
    id: crypto.randomUUID(), period, status: 'draf', employee_count: 25, total_gross: 0, total_net: 0,
    total_pph21: 0, total_bpjs_company: 0, total_bpjs_employee: 0, anomalies_count: 0, created_at: stamp, locked_at: null, include_thr,
  }
  payroll.unshift(run)
  return run
}, 'POST', { period, include_thr })

export const getAnomalies = (id: string) => endpoint(`/payroll-runs/${id}/anomalies`, () => list(anomalies.filter((item) => item.run_id === id)))
export const resolveAnomaly = (id: string) => endpoint(`/payroll-anomalies/${id}/resolve`, () => {
  const item = anomalies.find((anomaly) => anomaly.id === id)
  if (item) {
    item.resolved = true
    const run = payroll.find((entry) => entry.id === item.run_id)
    if (run) run.anomalies_count = 0
  }
}, 'POST')

export const processPayroll = (id: string, action: 'calculate' | 'lock' | 'send-payslips') =>
  endpoint(`/payroll-runs/${id}/${action}`, () => {
    const run = payroll.find((item) => item.id === id)
    if (!run) throw new Error('Periode penggajian tidak ditemukan.')
    if (action === 'calculate' && run.status === 'draf') {
      Object.assign(run, {
        status: 'dihitung', total_gross: 137500000, total_net: 133750000, total_pph21: 1875000,
        total_bpjs_company: 5850000, total_bpjs_employee: 1875000,
      })
      if (!payslips.some((slip) => slip.run_id === id)) {
        const demoSlips = payslips.filter((slip) => slip.run_id === payroll.find((entry) => entry.period === '2026-11')?.id)
        payslips.push(...demoSlips.map((slip) => ({ ...slip, id: crypto.randomUUID(), run_id: id, period: run.period })))
      }
    }
    if (action === 'lock' && ['dihitung', 'ditinjau'].includes(run.status) && !anomalies.some((item) => item.run_id === id && item.severity === 'kritis' && !item.resolved)) {
      run.status = 'dikunci'
      run.locked_at = stamp
    }
    return run
  }, 'POST')

export const getRunPayslips = (id: string,page=1) => endpoint(`/payroll-runs/${id}/payslips`+params({page,per_page:50}), () => list(payslips.filter((item) => item.run_id === id),page,50))
export const getMyPayslips = (employeeId: string, period?: string) =>
  endpoint(`/payslips/me${params({ period })}`, () => list(payslips.filter((item) => item.employee_id === employeeId && (!period || item.period === period) && payroll.some((run) => run.id === item.run_id && (run.status === 'dibayar' || run.status === 'dikunci')))))
export const getPayslip = (id: string) => endpoint(`/payslips/${id}`, () => {
  const item = payslips.find((slip) => slip.id === id)
  if (!item) throw new Error('Slip gaji tidak ditemukan.')
  return item
})
export async function getBankFile(id: string) {
  if (!useMock) return download(`/payroll-runs/${id}/bank-file`, 'transfer-bank.csv')
  const run = payroll.find((item) => item.id === id)
  if (!run || !['dikunci', 'dibayar'].includes(run.status)) throw new Error('Kunci periode sebelum mengunduh berkas.')
  exportCsv(['Periode', 'ID karyawan', 'Jumlah'], payslips.filter((item) => item.run_id === id)
    .map((item) => [item.period, item.employee_id, String(item.net)]), 'transfer-bank-demo.csv')
}
/** Jurnal akuntansi periode terkunci: beban gaji & BPJS, utang PPh 21, BPJS, gaji, kasbon. */
export async function getJournal(id: string) {
  if (!useMock) return download(`/payroll-runs/${id}/journal`, 'jurnal-payroll.csv')
  const run = payroll.find((item) => item.id === id)
  if (!run || !['dikunci', 'dibayar'].includes(run.status)) throw new Error('Kunci periode sebelum membuat jurnal.')
  exportCsv(['Akun', 'Debit', 'Kredit'], [
    ['Beban gaji dan upah', String(run.total_gross), '0'], ['Beban BPJS (perusahaan)', String(run.total_bpjs_company), '0'],
    ['Utang PPh 21', '0', String(run.total_pph21)], ['Utang BPJS', '0', String(run.total_bpjs_company + run.total_bpjs_employee)],
    ['Utang gaji', '0', String(run.total_gross - run.total_pph21 - run.total_bpjs_employee)],
  ], 'jurnal-payroll-demo.csv')
}
export const getReport = (kind: 'pph21' | 'bpjs', period: string) => endpoint(
  `/reports/${kind}${params({ period })}`,
  () => {
    const run = payroll.find((entry) => entry.period === period && entry.status !== 'draf')
    return list(run ? kind === 'pph21' ? [{ name: 'PPh 21', amount: run.total_pph21 }] : [
      { name: 'Iuran perusahaan', amount: run.total_bpjs_company }, { name: 'Iuran karyawan', amount: run.total_bpjs_employee },
    ] : [])
  },
)

// TODO kontrak
export const updatePayComponent = (id: string, input: { taxable: boolean; recurring: boolean }) =>
  endpoint(`/pay-components/${id}`, () => {
    const item = components.find((component) => component.id === id)
    if (!item) throw new Error('Komponen gaji tidak ditemukan.')
    return Object.assign(item, input)
  }, 'PATCH', input)
