import { collectPages, endpoint, useMock } from './client'
import type { AssistantMessage } from '../types/draft/phase3'
import { getMe } from './session'
import { getEmployee } from './employees'
import { getBalances } from './leave'

const conversations = new Map<string, AssistantMessage[]>()
const approved = new Set<string>()
function history() {
  const session = localStorage.getItem('hris_token') ?? ''
  if (!conversations.has(session)) conversations.set(session, [])
  return conversations.get(session)!
}
export const getMessages = () => collectPages('/assistant/history', () => structuredClone(history()))
function message(role: AssistantMessage['role'], content: string): AssistantMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    sources: [],
    proposed_actions: [],
    created_at: new Date().toISOString(),
  }
}

export async function readAssistantStream(
  stream: ReadableStream<Uint8Array>,
  update: (value: AssistantMessage) => void,
) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  let current = message('assistant', '')
  let done = false
  function block(text: string) {
    const lines = text.split(/\r?\n/)
    const payload = lines
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart())
      .join('\n')
    if (!payload) return
    const event =
      lines
        .find((l) => l.startsWith('event:'))
        ?.slice(6)
        .trim() ?? 'delta'
    if (event === 'error') throw new Error('Aliran jawaban terputus. Silakan coba lagi.')
    if (event === 'done') {
      const final = JSON.parse(payload) as AssistantMessage
      if (
        final.role !== 'assistant' ||
        typeof final.content !== 'string' ||
        !Array.isArray(final.sources) ||
        !Array.isArray(final.proposed_actions)
      )
        throw new Error('Format jawaban akhir tidak sesuai.')
      current = final
      done = true
    } else if (event === 'delta') {
      const { text } = JSON.parse(payload) as { text: string }
      if (typeof text !== 'string') throw new Error('Format bagian jawaban tidak sesuai.')
      current = { ...current, content: current.content + text }
    }
    update(current)
  }
  try {
    while (!done) {
      const chunk = await reader.read()
      pending += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true })
      const parts = pending.split(/\r?\n\r?\n/)
      pending = parts.pop() ?? ''
      for (const part of parts) {
        block(part)
        if (done) break
      }
      if (chunk.done) {
        if (!done && pending.trim()) block(pending)
        break
      }
    }
    if (!done) throw new Error('Jawaban belum lengkap. Silakan coba lagi.')
    return current
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

export async function sendMessage(
  content: string,
  update: (value: AssistantMessage) => void,
  signal: AbortSignal,
) {
  if (!useMock) {
    const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
    const response = await fetch(base + '/api/v1/assistant/messages', {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: 'Bearer ' + localStorage.getItem('hris_token'),
      },
      body: JSON.stringify({ content }),
    })
    if (!response.ok || !response.body) throw new Error('Jawaban Vana belum dapat dimuat.')
    return readAssistantStream(response.body, update)
  }
  const rows = history()
  const me = await getMe()
  const admin = me.role !== 'karyawan'
  const reply = message('assistant', '')
  if (/cuti/i.test(content)) {
    const balance = await getBalances(me.employee_id ?? '')
    reply.content =
      'Saldo cuti Anda tercatat **' + (balance.data[0]?.remaining ?? 0) + ' hari** pada data demo.'
    reply.sources = [{ label: 'Saldo cuti', link: admin ? '/admin/cuti' : '/app/cuti' }]
  } else if (/potongan|gaji/i.test(content)) {
    reply.content =
      'Buka rincian **pendapatan dan potongan** pada slip Anda untuk membandingkan periode. Penyebab kenaikan perlu diperiksa pada baris potongan terkait.'
    reply.sources = [{ label: 'Rincian gaji', link: admin ? '/admin/penggajian' : '/app/slip-gaji' }]
  } else if (/kontrak/i.test(content) && admin) {
    const { getContracts } = await import('./employees')
    const contracts = await getContracts(undefined, 60)
    const nextMonth = contracts.data.filter((c) => c.end_date?.startsWith('2027-01'))
    const names = await Promise.all(nextMonth.map((c) => getEmployee(c.employee_id)))
    reply.content =
      'Pada data demo Januari 2027, kontrak berikut akan berakhir: ' +
      names.map((p) => p.full_name).join(', ') +
      '.'
    reply.sources = [{ label: 'Daftar kontrak', link: '/admin/kontrak' }]
    reply.proposed_actions = [
      {
        id: crypto.randomUUID(),
        label: 'Buat pengingat tinjauan',
        kind: 'contract_reminder',
        summary: 'Tambahkan pengingat untuk meninjau kontrak pada notifikasi Anda.',
      },
    ]
  } else {
    reply.content =
      'Saya dapat membantu Anda menelusuri data kehadiran, cuti, atau slip gaji. Pilih sumber untuk memeriksa datanya.'
    reply.sources = [{ label: 'Kehadiran', link: admin ? '/admin/kehadiran' : '/app/kehadiran' }]
  }
  let partial = ''
  for (const word of reply.content.match(/\S+\s*/g) ?? []) {
    signal.throwIfAborted()
    partial += word
    update({ ...reply, content: partial, sources: [], proposed_actions: [] })
    await new Promise((resolve) => setTimeout(resolve, 16))
  }
  signal.throwIfAborted()
  rows.push(message('user', content), reply)
  update(reply)
  return reply
}
export const approveAssistantAction = (id: string) =>
  endpoint(
    '/assistant/actions/' + encodeURIComponent(id) + '/approve',
    async () => {
      const action = history()
        .flatMap((m) => m.proposed_actions)
        .find((a) => a.id === id)
      if (!action) throw new Error('Usulan tidak tersedia pada sesi Anda.')
      if (!approved.has(id)) {
        const { assistantReminders } = await import('../mocks/phase3')
        const session = localStorage.getItem('hris_token') ?? ''
        const notifications = assistantReminders.get(session) ?? []
        assistantReminders.set(session, notifications)
        const stamp = new Date().toISOString()
        notifications.unshift({
          id: crypto.randomUUID(),
          title: action.label,
          body: action.summary,
          link: '/admin/kontrak',
          read: false,
          created_at: stamp,
        })
        approved.add(id)
      }
      return { status: 'disetujui' }
    },
    'POST',
    undefined,
    id,
  )
