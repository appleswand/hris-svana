// AI dengan Workers AI (opsional): tanya Peraturan Perusahaan dan ringkasan laporan harian untuk atasan.
// Hanya berjalan bila binding AI terpasang (scripts/pasang.sh) DAN Pemilik menyalakan ai_enabled.
// Tanpa AI, Peraturan Perusahaan tetap bisa dicari: Vana menampilkan kutipan paling relevan apa adanya.
import { ADMIN, all, body, fail, first, json, list, notFound, query, run, textField } from './http.ts'
import { addDays, jakartaDate } from './rules/time.ts'
import { employeeScope, now } from './shared.ts'
import type { Ctx, Route, Row } from './types.ts'

const CHAT_MODEL = '@cf/meta/llama-3.1-8b-instruct'
const EMBED_MODEL = '@cf/baai/bge-m3' // multibahasa, termasuk Bahasa Indonesia
const CHUNK = 900

export async function aiOn(c: Ctx) {
  if (!c.env.AI) return false
  return Number((await first(c, 'SELECT ai_enabled FROM companies WHERE id = ?', c.user.company_id))?.ai_enabled) === 1
}

async function chat(c: Ctx, system: string, user: string) {
  const out = await c.env.AI!.run(CHAT_MODEL, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 700, temperature: 0.2 }) as { response?: string }
  return String(out.response ?? '').trim()
}

async function embed(c: Ctx, texts: string[]) {
  const out = await c.env.AI!.run(EMBED_MODEL, { text: texts }) as { data?: number[][] }
  return out.data ?? []
}

/** Potong teks per paragraf menjadi bagian ±900 karakter. */
export function chunkText(text: string) {
  const parts: string[] = []
  let current = ''
  for (const para of text.replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (current && current.length + para.length > CHUNK) { parts.push(current); current = '' }
    current = current ? `${current}\n\n${para}` : para
    while (current.length > CHUNK * 1.5) { parts.push(current.slice(0, CHUNK)); current = current.slice(CHUNK) }
  }
  if (current) parts.push(current)
  return parts
}

const words = (text: string) => new Set(text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 4))
const cosine = (a: number[], b: number[]) => {
  let dot = 0, na = 0, nb = 0
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

/** Bagian Peraturan Perusahaan paling relevan: vektor bila ada, selain itu kecocokan kata. */
export async function searchPolicy(c: Ctx, question: string, limit = 3) {
  const chunks = await all(c, 'SELECT k.text, k.embedding, d.title, d.id doc_id FROM policy_chunks k JOIN policy_docs d ON d.id = k.doc_id WHERE k.company_id = ?', c.user.company_id)
  if (!chunks.length) return []
  const useVectors = await aiOn(c) && chunks.some((k) => k.embedding)
  const q = useVectors ? (await embed(c, [question]))[0] : null
  const terms = words(question)
  return chunks.map((k) => ({
    title: String(k.title), doc_id: String(k.doc_id), text: String(k.text),
    score: q && k.embedding ? cosine(q, JSON.parse(String(k.embedding))) : [...words(String(k.text))].filter((w) => terms.has(w)).length / Math.max(1, terms.size),
    vector: !!(q && k.embedding),
  })).filter((k) => k.vector ? k.score >= 0.45 : k.score >= 0.25).sort((a, b) => b.score - a.score).slice(0, limit)
}

/** Jawaban Vana dari Peraturan Perusahaan, atau null bila tidak ada bagian yang relevan. */
export async function policyAnswer(c: Ctx, question: string, app: boolean) {
  const hits = await searchPolicy(c, question)
  if (!hits.length) return null
  const sources = [...new Map(hits.map((h) => [h.doc_id, { label: h.title, link: app ? '/app/kebijakan' : '/admin/kebijakan' }])).values()]
  if (await aiOn(c)) {
    const excerpts = hits.map((h, i) => `[${i + 1}] (${h.title})\n${h.text}`).join('\n\n')
    const reply = await chat(c,
      'Anda Vana, asisten HR. Jawab dalam Bahasa Indonesia yang sopan dan singkat, HANYA berdasarkan kutipan Peraturan Perusahaan yang diberikan. ' +
      'Sebutkan nomor kutipan yang dipakai, misalnya [1]. Bila jawabannya tidak ada di kutipan, katakan "Tidak tercantum di Peraturan Perusahaan; tanyakan ke Admin HR." ' +
      'Jangan mengarang angka, tanggal, atau aturan. Jangan memberi nasihat hukum.',
      `Pertanyaan: ${question}\n\nKutipan:\n${excerpts}`)
    if (reply) return { content: `${reply}\n\n_Dijawab AI dari Peraturan Perusahaan. Periksa kutipannya; bila ragu, tanyakan ke Admin HR._`, sources, actions: [] }
  }
  return {
    content: `Bagian Peraturan Perusahaan yang paling relevan:\n\n${hits.slice(0, 2).map((h) => `**${h.title}**\n> ${h.text.replace(/\n/g, '\n> ')}`).join('\n\n')}`,
    sources, actions: [],
  }
}

export const aiRoutes: Route[] = [
  { method: 'GET', path: '/policies', handler: async (c) => list(c, (await all(c, 'SELECT id, title, created_at FROM policy_docs WHERE company_id = ? ORDER BY title', c.user.company_id))) },
  {
    method: 'GET', path: '/policies/:id',
    handler: async (c) => await first(c, 'SELECT id, title, content, created_at FROM policy_docs WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Peraturan'),
  },
  // Teks Peraturan Perusahaan/SOP (tempel dari dokumen). Dipotong per bagian; vektor dibuat bila AI aktif.
  {
    method: 'POST', path: '/policies', roles: ADMIN,
    async handler(c) {
      const data = await body(c)
      const title = textField(data, 'title', 150)
      const content = String(data.content ?? '').trim()
      if (content.length < 50 || content.length > 300_000) fail(422, 'validasi', 'Isi teks peraturan 50–300.000 karakter.', { content: 'Tempel isi peraturan.' })
      const id = crypto.randomUUID()
      const parts = chunkText(content)
      const vectors = await aiOn(c) ? await embed(c, parts).catch(() => []) : []
      await c.env.DB.batch([
        c.env.DB.prepare('INSERT INTO policy_docs (id, company_id, title, content, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, c.user.company_id, title, content, now()),
        ...parts.map((text, i) => c.env.DB.prepare('INSERT INTO policy_chunks (id, company_id, doc_id, idx, text, embedding) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), c.user.company_id, id, i, text, vectors[i] ? JSON.stringify(vectors[i]) : null)),
      ])
      return json({ id, title, chunks: parts.length, vectors: vectors.length > 0 }, 201)
    },
  },
  {
    method: 'DELETE', path: '/policies/:id', roles: ADMIN,
    async handler(c) {
      const doc = await first(c, 'SELECT id FROM policy_docs WHERE id = ? AND company_id = ?', c.params.id, c.user.company_id) ?? notFound('Peraturan')
      await c.env.DB.batch([c.env.DB.prepare('DELETE FROM policy_chunks WHERE doc_id = ?').bind(doc.id), c.env.DB.prepare('DELETE FROM policy_docs WHERE id = ?').bind(doc.id)])
      return new Response(null, { status: 204 })
    },
  },
  // Ringkasan laporan harian tim untuk atasan/Admin HR (AI bila aktif; selain itu rekap biasa).
  {
    method: 'GET', path: '/daily-reports/summary',
    async handler(c) {
      if (!['manajer', 'admin_hr', 'owner'].includes(c.user.role)) fail(403, 'dilarang', 'Ringkasan hanya untuk atasan dan Admin HR.')
      const from = query(c, 'from') ?? addDays(jakartaDate(), -6), to = query(c, 'to') ?? jakartaDate()
      const scope = employeeScope(c)
      const reports = await all(c, `SELECT d.date, d.activities, d.obstacles, d.status, e.full_name FROM daily_reports d JOIN employees e ON e.id = d.employee_id
        WHERE d.company_id = ? AND ${scope.sql} AND d.date BETWEEN ? AND ? AND d.status != 'ditolak' ORDER BY d.date LIMIT 200`, c.user.company_id, ...scope.args, from, to)
      const obstacles = reports.filter((r) => r.obstacles).map((r: Row) => `${String(r.full_name)} (${String(r.date)}): ${String(r.obstacles)}`)
      const base = { from, to, report_count: reports.length, people: new Set(reports.map((r) => r.full_name)).size, waiting: reports.filter((r) => r.status === 'diajukan').length }
      if (reports.length && await aiOn(c)) {
        const text = reports.map((r) => `- ${String(r.full_name)}, ${String(r.date)}: ${String(r.activities).slice(0, 600)}${r.obstacles ? ` | Kendala: ${String(r.obstacles).slice(0, 300)}` : ''}`).join('\n')
        const summary = await chat(c,
          'Anda membantu atasan membaca laporan harian tim. Tulis ringkasan dalam Bahasa Indonesia, maksimal 8 poin: capaian utama, kendala yang berulang, dan siapa yang mungkin perlu dibantu. ' +
          'Hanya gunakan isi laporan; jangan mengarang angka; jangan memberi nilai, peringkat, atau saran sanksi.', text)
        if (summary) return { ...base, ai: true, summary: `${summary}\n\n_Ringkasan dibuat AI dari ${reports.length} laporan. Baca laporan aslinya sebelum mengambil keputusan._`, obstacles }
      }
      return { ...base, ai: false, summary: null, obstacles }
    },
  },
]
