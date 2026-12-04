import { anomalies, components, payroll, payslips, stamp } from '../mocks/data'
import type { PayrollRun } from '../types'
import { download, endpoint, list, params, useMock } from './client'

export const getComponents = () => endpoint('/pay-components', () => list(components))
export const getPayroll = () => endpoint('/payroll-runs', () => list(payroll))
export const createPayroll = (period: string) => endpoint('/payroll-runs', () => {
  if (payroll.some((run) => run.period === period)) throw new Error('Periode ini sudah tersedia.')
  const run: PayrollRun = {
    id: crypto.randomUUID(), period, status: 'draf', employee_count: 25, total_gross: 0, total_net: 0,
    total_pph21: 0, total_bpjs_company: 0, total_bpjs_employee: 0, anomalies_count: 0, created_at: stamp, locked_at: null,
  }
  payroll.unshift(run)
  return run
}, 'POST', { period })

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
    }
    if (action === 'lock' && run.status === 'dihitung' && !run.anomalies_count) {
      run.status = 'dikunci'
      run.locked_at = stamp
    }
    return run
  }, 'POST')

export const getRunPayslips = (id: string) => endpoint(`/payroll-runs/${id}/payslips`, () => list(payslips.filter((item) => item.run_id === id)))
export const getMyPayslips = (employeeId: string, period?: string) =>
  endpoint(`/payslips/me${params({ period })}`, () => list(payslips.filter((item) => item.employee_id === employeeId && (!period || item.period === period))))
export const getPayslip = (id: string) => endpoint(`/payslips/${id}`, () => {
  const item = payslips.find((slip) => slip.id === id)
  if (!item) throw new Error('Slip gaji tidak ditemukan.')
  return item
})
export const getBankFile = (id: string) => useMock
  ? Promise.reject(new Error('Berkas bank tersedia saat API organisasi tersambung.'))
  : download(`/payroll-runs/${id}/bank-file`, 'transfer-bank.csv')
export const getReport = (kind: 'pph21' | 'bpjs', period: string) => endpoint(
  `/reports/${kind}${params({ period })}`,
  () => {
    const run = payroll.find((entry) => entry.period === period && entry.status !== 'draf')
    return list(run ? kind === 'pph21' ? [{ name: 'PPh 21', amount: run.total_pph21 }] : [
      { name: 'Iuran perusahaan', amount: run.total_bpjs_company }, { name: 'Iuran karyawan', amount: run.total_bpjs_employee },
    ] : [])
  },
)
