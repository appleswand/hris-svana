// Mesin alur persetujuan: memilih langkah dari alur aktif, membuat tugas satu per satu, menyelesaikan pengajuan.
import { emit } from './developer.ts'
import { all, fail, first, isAdmin, run } from './http.ts'
import { kasbonPeriod } from './rules/labor.ts'
import { addMonths, jakartaDate } from './rules/time.ts'
import { notify, now, usersOfEmployees } from './shared.ts'
import type { Ctx, Row } from './types.ts'

export const REQUEST_TYPES = ['cuti', 'lembur', 'reimbursement', 'kasbon', 'offer', 'resign'] as const
export type RequestType = typeof REQUEST_TYPES[number]
export const APPROVER_KINDS = ['atasan_langsung', 'jabatan', 'orang', 'admin_hr'] as const
export interface Step {
  order: number
  approver_kind: typeof APPROVER_KINDS[number]
  approver_ref: string | null
  condition: { field: string; op: string; value: number } | null
}

const LABEL: Record<RequestType, string> = {
  cuti: 'Cuti', lembur: 'Lembur', reimbursement: 'Reimbursement', kasbon: 'Kasbon', offer: 'Penawaran kerja', resign: 'Pengunduran diri',
}
const DEFAULT_STEP = (type: RequestType): Step => ({ order: 1, approver_kind: type === 'offer' ? 'admin_hr' : 'atasan_langsung', approver_ref: null, condition: null })

// Tabel sumber tiap jenis pengajuan; status pengajuan diperbarui saat rangkaian selesai.
const SOURCE: Partial<Record<RequestType, string>> = {
  cuti: 'leave_requests', lembur: 'overtime_requests', reimbursement: 'claims', kasbon: 'loans', resign: 'resignations',
}

export const taskRow = (t: Row) => ({
  id: t.id, request_type: t.request_type, request_id: t.request_id, requester_id: t.requester_id ?? null, summary: t.summary,
  step_order: Number(t.step_order), status: t.status, due_at: t.due_at ?? null, approver_kind: t.approver_kind, approver_ref: t.approver_ref ?? null,
})

async function assignees(c: Ctx, task: Row) {
  if (task.approver_kind === 'jabatan') {
    const holders = await all<{ id: string }>(c, "SELECT id FROM employees WHERE position_id = ? AND status IN ('aktif','cuti')", task.approver_ref)
    return usersOfEmployees(c, holders.map((h) => h.id))
  }
  if (task.approver_kind !== 'admin_hr') return usersOfEmployees(c, [String(task.approver_ref)])
  const admins = await all<{ id: string }>(c, "SELECT id FROM users WHERE company_id = ? AND active = 1 AND role = 'admin_hr'", c.user.company_id)
  return admins.length ? admins.map((a) => a.id)
    : (await all<{ id: string }>(c, "SELECT id FROM users WHERE company_id = ? AND active = 1 AND role = 'owner'", c.user.company_id)).map((a) => a.id)
}

async function createTask(c: Ctx, chain: Row, step: Step) {
  let kind = step.approver_kind
  let ref = step.approver_ref
  if (kind === 'atasan_langsung') {
    const requester = chain.requester_id ? await first(c, 'SELECT manager_id FROM employees WHERE id = ?', chain.requester_id) : null
    ref = (requester?.manager_id as string | null) ?? null
    if (!ref) kind = 'admin_hr' // tanpa atasan, diputuskan Admin HR
  }
  const task = {
    id: crypto.randomUUID(), request_type: chain.request_type, request_id: chain.request_id, requester_id: chain.requester_id ?? null,
    summary: chain.summary, step_order: step.order, approver_kind: kind, approver_ref: kind === 'admin_hr' ? null : ref,
  }
  await run(c, `INSERT INTO approval_tasks (id, company_id, request_type, request_id, requester_id, summary, step_order, approver_kind, approver_ref, due_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`, task.id, c.user.company_id, task.request_type, task.request_id, task.requester_id,
    task.summary, task.step_order, task.approver_kind, task.approver_ref, now())
  await notify(c, await assignees(c, task), `Persetujuan ${LABEL[chain.request_type as RequestType].toLowerCase()} menunggu`, String(chain.summary), '/admin/persetujuan')
}

/** Buka rangkaian persetujuan untuk pengajuan baru. amount dipakai untuk kondisi "nominal >". */
export async function openApproval(c: Ctx, type: RequestType, requestId: string, requesterId: string | null, summary: string, amount = 0) {
  const flow = await first(c, 'SELECT steps_json FROM approval_flows WHERE company_id = ? AND request_type = ? AND active = 1 ORDER BY updated_at DESC LIMIT 1', c.user.company_id, type)
  let steps = (flow ? JSON.parse(String(flow.steps_json)) as Step[] : [DEFAULT_STEP(type)])
    .filter((s) => !s.condition || amount > s.condition.value)
  if (!steps.length) steps = [DEFAULT_STEP(type)]
  steps = steps.map((s, i) => ({ ...s, order: i + 1 }))
  const chain = { request_type: type, request_id: requestId, company_id: c.user.company_id, requester_id: requesterId, summary, amount, steps_json: JSON.stringify(steps) }
  await run(c, `INSERT INTO approval_chains (request_type, request_id, company_id, requester_id, summary, amount, steps_json) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    type, requestId, c.user.company_id, requesterId, summary, amount, chain.steps_json)
  await createTask(c, chain, steps[0])
}

export async function canDecide(c: Ctx, task: Row) {
  if (task.requester_id && task.requester_id === c.user.employee_id) return false
  if (isAdmin(c)) return true // Admin HR dan Pemilik boleh mengambil alih
  if (!c.user.employee_id) return false
  if (task.approver_kind === 'jabatan') {
    const me = await first(c, 'SELECT position_id FROM employees WHERE id = ?', c.user.employee_id)
    return me?.position_id === task.approver_ref
  }
  return task.approver_kind !== 'admin_hr' && task.approver_ref === c.user.employee_id
}

/** Periksa semua tugas lebih dulu; bila satu gagal, tidak ada yang diubah. */
export async function checkDecision(c: Ctx, task: Row | null, status: string) {
  if (!task || task.status !== 'menunggu') fail(409, 'sudah_diproses', 'Pilih tugas yang masih menunggu.')
  if (!await canDecide(c, task!)) fail(403, 'dilarang', `Anda tidak berwenang memutuskan "${String(task!.summary)}".`)
  if (status === 'disetujui' && task!.request_type === 'lembur') {
    const overtime = await first(c, 'SELECT employee_consent FROM overtime_requests WHERE id = ?', task!.request_id)
    if (!Number(overtime?.employee_consent)) fail(422, 'butuh_persetujuan_karyawan', 'Lembur memerlukan persetujuan karyawan.')
  }
}

export async function decide(c: Ctx, task: Row, status: 'disetujui' | 'ditolak', note: string | null = null) {
  await run(c, 'UPDATE approval_tasks SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', status, c.user.id, now(), task.id)
  const chain = (await first(c, 'SELECT * FROM approval_chains WHERE request_type = ? AND request_id = ?', task.request_type, task.request_id))!
  const steps = JSON.parse(String(chain.steps_json)) as Step[]
  const next = steps.find((s) => s.order === Number(task.step_order) + 1)
  if (status === 'disetujui' && next) return createTask(c, chain, next)
  await run(c, 'UPDATE approval_chains SET status = ? WHERE request_type = ? AND request_id = ?', status, task.request_type, task.request_id)
  await finalize(c, chain, status, note)
}

async function finalize(c: Ctx, chain: Row, status: 'disetujui' | 'ditolak', note: string | null) {
  const type = chain.request_type as RequestType
  const table = SOURCE[type]
  if (type === 'cuti') {
    await run(c, 'UPDATE leave_requests SET status = ?, approver_id = ?, decided_at = ?, note = COALESCE(?, note) WHERE id = ?', status, c.user.id, now(), note, chain.request_id)
    if (status === 'disetujui') {
      const leave = (await first(c, 'SELECT employee_id, start_date, end_date FROM leave_requests WHERE id = ?', chain.request_id))!
      await emit(c, 'leave.approved', { leave_request_id: chain.request_id, ...leave })
    }
  } else if (table) {
    await run(c, `UPDATE ${table} SET status = ? WHERE id = ?`, status, chain.request_id)
  }
  if (type === 'kasbon' && status === 'disetujui') {
    const loan = (await first(c, 'SELECT principal, tenor FROM loans WHERE id = ?', chain.request_id))!
    const locked = new Set((await all(c, "SELECT period FROM payroll_runs WHERE company_id = ? AND status IN ('dikunci','dibayar')", c.user.company_id)).map((r) => String(r.period)))
    // Dicicil rata per bulan mulai periode payroll terbuka berikutnya; sisa pembulatan masuk cicilan terakhir.
    const tenor = Math.max(1, Number(loan.tenor ?? 1)), principal = Number(loan.principal), part = Math.floor(principal / tenor)
    const first_period = kasbonPeriod(jakartaDate(), locked)
    for (let i = 0; i < tenor; i++) {
      await run(c, 'INSERT INTO loan_installments (loan_id, period, amount) VALUES (?, ?, ?)', chain.request_id,
        addMonths(first_period + '-01', i).slice(0, 7), i === tenor - 1 ? principal - part * (tenor - 1) : part)
    }
  }
  if (chain.requester_id) {
    await notify(c, await usersOfEmployees(c, [String(chain.requester_id)]), `${LABEL[type]} ${status}`, String(chain.summary), '/app/layanan')
  }
}

/** Pengajuan dibatalkan pemohon: tugas yang masih menunggu dihapus dari kotak masuk. */
export const cancelApproval = (c: Ctx, type: RequestType, requestId: string) =>
  run(c, "DELETE FROM approval_tasks WHERE request_type = ? AND request_id = ? AND status = 'menunggu'", type, requestId)

export const pendingTask = (c: Ctx, type: RequestType, requestId: string) =>
  first(c, "SELECT * FROM approval_tasks WHERE request_type = ? AND request_id = ? AND status = 'menunggu' ORDER BY step_order DESC LIMIT 1", type, requestId)
