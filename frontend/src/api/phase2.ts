import type { DraftCollections, RequestType, Status } from '../types/draft'
import type { List } from '../types'
import { fixtures, nextSteps, openDemoApproval, severance } from '../mocks/phase2'
import { employees, leaves } from '../mocks/data'
import { endpoint, list, params } from './client'

type Key = keyof DraftCollections
export type Scope = 'admin' | 'me' | 'team' | 'public'
export type Collection<K extends Key> = DraftCollections[K]
const path = (key: Key) => '/draft/' + key

export async function readPage<K extends Key>(
  key: K,
  scope: Scope,
  employeeId?: string, page=1,per_page=50,
): Promise<List<Collection<K>>> {
  const rows: Collection<K>[] = fixtures[key]
  return endpoint<List<Collection<K>>>(path(key) + params({ scope,page,per_page }), () => {
    if (key === 'tasks') syncDemoLeaveTasks()
    const team = employees
      .filter((person) => person.manager_id === employeeId)
      .map((person) => person.id)
    const filtered = rows.filter((row) => {
      if (scope === 'admin') return true
      if (scope === 'public') return key === 'jobs' && 'status' in row && row.status === 'terbit'
      if ('signers' in row) return row.signers.some((signer) => signer.employee_id === employeeId)
      const owner = 'employee_id' in row ? row.employee_id : 'requester_id' in row ? row.requester_id : ''
      return scope === 'team' ? team.includes(owner) : !!employeeId && owner === employeeId
    })
    return structuredClone(list(filtered,page,per_page))
  })
}
export async function readRows<K extends Key>(key:K,scope:Scope,employeeId?:string):Promise<Collection<K>[]>{
  const result=await readPage(key,scope,employeeId)
  const all = [...result.data]
  for (let page = result.meta.page + 1; all.length < result.meta.total; page++) {
    const next = await readPage(key,scope,employeeId,page)
    if (!next.data.length) break
    all.push(...next.data)
  }
  return all
}

export function saveRow<K extends Key>(key: K, input: Omit<Collection<K>, 'id'>, id?: string) {
  return endpoint(
    path(key) + (id ? '/' + id : ''),
    () => {
      const rows: Collection<K>[] = fixtures[key]
      const row = { ...input, id: id ?? crypto.randomUUID() } as Collection<K>
      const index = rows.findIndex((item) => item.id === id)
      if (id && index < 0) throw new Error('Data sudah tidak tersedia.')
      if (index >= 0) rows[index] = row
      else rows.unshift(row)
      return row
    },
    id ? 'PATCH' : 'POST',
    input,
  )
}

const sources = {
  lembur: 'overtime',
  reimbursement: 'claims',
  kasbon: 'loans',
  resign: 'resignations',
  offer: 'offers',
} as const
export function submitRequest(
  type: Exclude<RequestType, 'cuti' | 'offer'>,
  body: FormData,
  employee_id: string,
) {
  if (type === 'lembur') {
    const consent = body.get('employee_consent')
    body.set('employee_consent', String(consent === 'on' || consent === 'true'))
  }
  return endpoint(
    path(sources[type]),
    () => {
      const get = (key: string) => String(body.get(key) ?? '')
      const id = crypto.randomUUID()
      const base = { id, employee_id, status: 'menunggu' as const }
      if (type === 'lembur')
        fixtures.overtime.unshift({
          ...base,
          date: get('date'),
          start_time: get('start_time'),
          end_time: get('end_time'),
          hours: 2,
          reason: get('reason'),
          employee_consent: get('employee_consent') === 'true',
          limit_warning: null,
        })
      if (type === 'kasbon')
        fixtures.loans.unshift({
          ...base,
          kind: 'kasbon',
          principal: Number(get('principal')),
          installments: [],
        })
      if (type === 'reimbursement') {
        const file = body.get('receipt')
        if (!(file instanceof File) || !file.size) throw new Error('Foto struk wajib diunggah.')
        fixtures.claims.unshift({
          ...base,
          category: get('category'),
          amount: Number(get('amount')),
          receipt_url: URL.createObjectURL(file),
          ocr: { merchant: get('merchant'), date: get('date'), amount: Number(get('amount')) },
        })
      }
      if (type === 'resign') {
        fixtures.resignations.unshift({
          ...base,
          last_day: get('last_day'),
          submitted_at: new Date().toISOString(),
          reason: get('reason'),
        })
        for (const kind of ['aset', 'serah_terima', 'akses', 'dokumen'] as const)
          fixtures.offboarding.push({
            id: crypto.randomUUID(),
            employee_id,
            title: kind.replace('_', ' '),
            kind,
            done: false,
          })
      }
      openDemoApproval(
        type,
        id,
        employee_id,
        get('reason') || get('category') || 'Pengajuan ' + type,
        Number(get('amount') || get('principal')),
      )
      return { id }
    },
    'POST',
    body,
  )
}

function syncDemoLeaveTasks() {
  for (const leave of leaves) {
    const task = fixtures.tasks.find((t) => t.request_type === 'cuti' && t.request_id === leave.id)
    if (leave.status === 'dibatalkan') {
      if (task) fixtures.tasks.splice(fixtures.tasks.indexOf(task), 1)
      continue
    }
    if (task) task.status = leave.status
    else
      fixtures.tasks.push({
        id: leave.id,
        request_type: 'cuti',
        request_id: leave.id,
        requester_id: leave.employee_id,
        summary: leave.reason,
        step_order: 1,
        status: leave.status,
        due_at: null,
      })
  }
}

export function decideTasks(ids: string[], status: Exclude<Status, 'menunggu'>) {
  return endpoint(
    '/draft/tasks/decide',
    () => {
      const tasks = ids.map((id) => fixtures.tasks.find((task) => task.id === id))
      if (!ids.length || tasks.some((task) => !task || task.status !== 'menunggu'))
        throw new Error('Pilih tugas yang masih menunggu.')
      for (const task of tasks) {
        if (
          status === 'disetujui' &&
          task?.request_type === 'lembur' &&
          !fixtures.overtime.find((row) => row.id === task.request_id)?.employee_consent
        )
          throw new Error('Lembur memerlukan persetujuan karyawan.')
      }
      for (const task of tasks) {
        if (!task) continue
        task.status = status
        const remaining = nextSteps.get(task.request_id)
        if (status === 'disetujui' && remaining?.length) {
          fixtures.tasks.unshift({
            ...task,
            id: crypto.randomUUID(),
            step_order: remaining.shift()!,
            status: 'menunggu',
          })
          continue
        }
        const source = task.request_type === 'cuti' ? leaves : fixtures[sources[task.request_type]]
        const row = source.find((item) => item.id === task.request_id)
        if (row && 'status' in row) row.status = status
      }
    },
    'POST',
    { ids, status },
  )
}

export function readOcr(receipt: File) {
  const body = new FormData()
  body.set('receipt', receipt)
  return endpoint(
    '/draft/claims/ocr',
    () => ({ merchant: 'Toko Contoh', date: '2026-12-04', amount: 75000 }),
    'POST',
    body,
  )
}

export function applyJob(job_id: string, body: FormData) {
  return endpoint(
    '/draft/jobs/' + job_id + '/apply',
    () => {
      if (!fixtures.jobs.some((job) => job.id === job_id && job.status === 'terbit'))
        throw new Error('Lowongan telah ditutup.')
      const cv = body.get('cv')
      if (!(cv instanceof File) || !cv.size || cv.type !== 'application/pdf' || cv.size > 10 * 1024 * 1024)
        throw new Error('Pilih CV PDF hingga 10 MB.')
      const id = crypto.randomUUID()
      fixtures.candidates.push({
        id,
        full_name: String(body.get('full_name')),
        email: String(body.get('email')),
        phone_wa: String(body.get('phone_wa')),
        source: 'Karier',
        cv_url: URL.createObjectURL(cv),
      })
      fixtures.applications.push({
        id: crypto.randomUUID(),
        candidate_id: id,
        job_id,
        stage: 'baru',
        hr_override: false,
        ai_score: null,
        ai_reasons: [],
      })
    },
    'POST',
    body,
  )
}

export function uploadTask(id: string, file: File) {
  const body = new FormData()
  body.set('document', file)
  return endpoint(
    '/draft/onboarding/' + id + '/document',
    () => {
      const task = fixtures.onboarding.find((item) => item.id === id)
      if (!task) throw new Error('Tugas tidak ditemukan.')
      fixtures.uploads.push({
        id: crypto.randomUUID(),
        parent_id: id,
        text: file.name,
        date: new Date().toISOString().slice(0, 10),
      })
      task.done = true
    },
    'POST',
    body,
  )
}

export const getSeverance = (employee_id: string) =>
  endpoint('/draft/severance/' + employee_id, () => ({ employee_id, ...severance }))
export const finishExit = (id: string) =>
  endpoint(
    '/draft/resignations/' + id + '/finish',
    () => {
      const row = fixtures.resignations.find((item) => item.id === id)
      if (!row || row.status !== 'disetujui') throw new Error('Pengunduran diri belum disetujui.')
      if (fixtures.assets.some((asset) => asset.holder_employee_id === row.employee_id))
        throw new Error('Kembalikan seluruh aset sebelum menyelesaikan offboarding.')
      row.status = 'selesai'
    },
    'POST',
  )

export function signDocument(id: string, employee_id: string) {
  return endpoint(
    '/draft/signatures/' + id + '/sign',
    () => {
      const doc = fixtures.signatures.find((item) => item.id === id)
      const signer = doc?.signers.find((item) => item.employee_id === employee_id)
      if (!doc || !signer || signer.status !== 'menunggu')
        throw new Error('Dokumen tidak tersedia untuk ditandatangani.')
      signer.status = 'ditandatangani'
      if (doc.signers.every((item) => item.status === 'ditandatangani')) doc.status = 'ditandatangani'
    },
    'POST',
  )
}
