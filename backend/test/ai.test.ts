// Peraturan Perusahaan: tanpa AI Vana menampilkan kutipan; dengan Workers AI (ditiru) Vana menjawab dan merangkum laporan.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../src/index.ts'
import { chunkText } from '../src/ai.ts'
import type { Env } from '../src/types.ts'
import { client, testEnv } from './helpers.ts'

const frames = (text: string) => text.trim().split(/\n\n/).map((block) => ({ event: block.match(/^event: (.*)$/m)?.[1], data: JSON.parse(block.match(/^data: (.*)$/m)![1]) }))
const POLICY = `BAB V CUTI\n\nPasal 12. Cuti melahirkan diberikan selama tiga bulan dengan upah penuh.\n\nPasal 13. Cuti menikah diberikan tiga hari kerja.\n\n${'Ketentuan umum lain. '.repeat(80)}`

async function setup(env: Env) {
  const call = client(worker, env)
  const owner = (await call('POST', '/setup', { headers: { Authorization: 'Bearer setup-rahasia' }, json: { company_name: 'Svana', owner_name: 'Pemilik' } })).data.token
  return { call, owner }
}

test('potong teks peraturan', () => {
  const parts = chunkText(POLICY)
  assert.ok(parts.length >= 2)
  assert.ok(parts.every((p) => p.length <= 1350))
})

test('tanpa AI: kutipan Peraturan Perusahaan', async () => {
  const { call, owner } = await setup(testEnv())
  const doc = await call('POST', '/policies', { token: owner, json: { title: 'Peraturan Perusahaan 2026', content: POLICY } })
  assert.equal(doc.data.vectors, false)
  const done = frames((await call('POST', '/assistant/messages', { token: owner, json: { content: 'Berapa lama cuti melahirkan menurut peraturan?' } })).data.text).at(-1)!
  assert.match(done.data.content, /Pasal 12\. Cuti melahirkan/)
  assert.equal(done.data.sources[0].label, 'Peraturan Perusahaan 2026')
  const summary = (await call('GET', '/daily-reports/summary', { token: owner })).data
  assert.equal(summary.ai, false)
})

test('dengan AI: jawaban dan ringkasan dari Workers AI', async () => {
  const calls: string[] = []
  const vector = (t: string) => [/melahirkan/i.test(t) ? 1 : 0, /menikah/i.test(t) ? 1 : 0, 0.1]
  const env = { ...testEnv(), AI: { run: async (model: string, input: unknown) => {
    calls.push(model)
    const i = input as { text?: string[] }
    return model.includes('bge') ? { data: i.text!.map(vector) } : { response: 'Cuti melahirkan tiga bulan dengan upah penuh [1].' }
  } } }
  const { call, owner } = await setup(env)
  assert.equal((await call('PATCH', '/company', { token: owner, json: { ai_enabled: true } })).data.ai_enabled, true)
  assert.equal((await call('POST', '/policies', { token: owner, json: { title: 'PP', content: POLICY } })).data.vectors, true)
  const done = frames((await call('POST', '/assistant/messages', { token: owner, json: { content: 'Bagaimana ketentuan melahirkan?' } })).data.text).at(-1)!
  assert.match(done.data.content, /^Cuti melahirkan tiga bulan dengan upah penuh \[1\]\.[\s\S]*Dijawab AI/)
  assert.ok(calls.includes('@cf/meta/llama-3.1-8b-instruct'))
})
