// Fase 3 · Radar kepatuhan dan Tanya Vana.
// Vana versi ini berbasis aturan: mengenali topik pertanyaan lalu menjawab dari data milik penanya sendiri, lengkap dengan sumber.
// Belum memakai model bahasa (LLM); jawaban tidak dikarang. Tindakan hanya berupa usulan yang wajib disetujui pengguna.
import { ADMIN, all, body, fail, first, isAdmin, list, notFound, run, textField } from '../http.ts'
import { OVERTIME_WEEK_LIMIT, hours, weekStart } from '../rules/labor.ts'
import { addDays, addMonths, contractWarning, daysBetween, jakartaDate, jakartaStamp } from '../rules/time.ts'
import { employeeScope, idempotent, notify, now } from '../shared.ts'
import type { Ctx, Route, Row } from '../types.ts'
import { balances } from './time.ts'
import { policyAnswer } from '../ai.ts'

type Severity = 'info' | 'peringatan' | 'kritis'
interface Item { id: string; category: string; severity: Severity; title: string; detail: string; affected_count: number; link: string; due_date: string | null }

const ORDER: Record<Severity, number> = { kritis: 0, peringatan: 1, info: 2 }
const ACTIVE = "e.status IN ('aktif', 'cuti')"
const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID')
const md = (s: unknown) => String(s ?? '').replace(/([\\`*_{}[\]()#+\-.!|<>~])/g, '\\$1')

/** Tanggal jatuh tempo yang jatuh pada Sabtu/Minggu/libur bergeser ke hari kerja berikutnya (PMK 81/2024). */
function nextWorkday(date: string, holidays: Set<string>) {
  let d = date
  while ([0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay()) || holidays.has(d)) d = addDays(d, 1)
  return d
}
const severityByDays = (due: string, today: string): Severity => daysBetween(today, due) <= 5 ? 'peringatan' : 'info'

/**
 * Temuan radar dihitung langsung dari data. Pengingat administratif, bukan penetapan kewajiban hukum.
 * Dengan `entity`, hanya karyawan entitas itu yang dihitung dan temuan tingkat organisasi (privasi) dilewati.
 */
export async function complianceItems(c: Ctx, entity?: string): Promise<Item[]> {
  const today = jakartaDate()
  const ent = entity ? ' AND COALESCE(e.entity_id, e.company_id) = ?' : ''
  const entArgs = entity ? [entity] : []
  const company = (await first(c, 'SELECT * FROM companies WHERE id = ?', c.user.company_id))!
  const items: Item[] = []
  const push = (item: Item) => { if (item.affected_count > 0) items.push(item) }

  // Lisensi profesi (STR, SIP, sertifikat): habis atau habis dalam 60 hari.
  const licences = await all(c, `SELECT k.expires_on FROM credentials k JOIN employees e ON e.id = k.employee_id
    WHERE k.company_id = ? AND ${ACTIVE} AND k.expires_on IS NOT NULL${ent}`, c.user.company_id, ...entArgs)
  const licenceExpired = licences.filter((k) => String(k.expires_on) < today)
  const licenceEnding = licences.filter((k) => String(k.expires_on) >= today && daysBetween(today, String(k.expires_on)) <= 60)
  push({ id: 'lisensi-habis', category: 'dokumen', severity: 'kritis', title: 'Lisensi profesi sudah habis', detail: 'STR, SIP, atau sertifikat yang sudah tidak berlaku. Karyawan mungkin tidak boleh bertugas sampai diperpanjang.',
    link: '/admin/lisensi', due_date: licenceExpired.map((k) => String(k.expires_on)).sort()[0] ?? null, affected_count: licenceExpired.length })
  push({ id: 'lisensi-berakhir', category: 'dokumen', severity: 'peringatan', title: 'Lisensi profesi habis dalam 60 hari', detail: 'Ingatkan karyawan memperpanjang sebelum habis.',
    link: '/admin/lisensi', due_date: licenceEnding.map((k) => String(k.expires_on)).sort()[0] ?? null, affected_count: licenceEnding.length })

  // Kontrak: kontrak terbaru setiap karyawan aktif.
  const contracts = await all(c, `SELECT k.*, e.full_name FROM contracts k JOIN employees e ON e.id = k.employee_id
    WHERE k.company_id = ? AND ${ACTIVE} AND k.type = 'PKWT' AND k.start_date = (SELECT MAX(start_date) FROM contracts WHERE employee_id = k.employee_id)${ent}`, c.user.company_id, ...entArgs)
  const expired = contracts.filter((k) => k.end_date && String(k.end_date) < today)
  const ending = contracts.filter((k) => k.end_date && String(k.end_date) >= today && daysBetween(today, String(k.end_date)) <= 60)
  // Pesan pelanggaran batas PKWT dari contractWarning selalu menyebut "UU 27/2026".
  const overLimit = contracts.filter((k) => /UU 27\/2026/.test(contractWarning({ type: 'PKWT', start_date: String(k.start_date), end_date: k.end_date ? String(k.end_date) : null, extension_no: Number(k.extension_no) }, today) ?? ''))
  const earliest = (rows: Row[]) => rows.map((k) => String(k.end_date)).sort()[0] ?? null
  push({ id: 'kontrak-lewat', category: 'kontrak', severity: 'kritis', title: 'PKWT sudah berakhir, karyawan masih aktif', link: '/admin/kontrak', due_date: earliest(expired), affected_count: expired.length,
    detail: 'Perpanjang, angkat menjadi PKWTT, atau selesaikan hubungan kerja sesuai ketentuan.' })
  push({ id: 'kontrak-berakhir', category: 'kontrak', severity: 'peringatan', title: 'PKWT berakhir dalam 60 hari', link: '/admin/kontrak', due_date: earliest(ending), affected_count: ending.length,
    detail: 'Tinjau rencana perpanjangan, pengangkatan, atau pengakhiran sebelum tanggal berakhir.' })
  push({ id: 'kontrak-batas', category: 'kontrak', severity: 'kritis', title: 'PKWT melewati batas jangka waktu', link: '/admin/kontrak', due_date: null, affected_count: overLimit.length,
    detail: 'UU 27/2026: kontrak awal maks. 2 tahun dan perpanjangan maks. 2 kali @ 1 tahun.' })
  const noContract = Number((await first(c, `SELECT COUNT(*) n FROM employees e WHERE e.company_id = ? AND ${ACTIVE} AND e.employment_type = 'PKWT'
    AND NOT EXISTS (SELECT 1 FROM contracts k WHERE k.employee_id = e.id)${ent}`, c.user.company_id, ...entArgs))?.n ?? 0)
  push({ id: 'kontrak-kosong', category: 'kontrak', severity: 'peringatan', title: 'Karyawan PKWT tanpa data kontrak', link: '/admin/kontrak', due_date: null, affected_count: noContract,
    detail: 'Catat tanggal mulai dan berakhir agar batas PKWT bisa dipantau.' })

  // Lembur minggu berjalan (menunggu + disetujui).
  const week = weekStart(today)
  const weekly = await all(c, `SELECT o.employee_id, SUM(o.minutes) m FROM overtime_requests o JOIN employees e ON e.id = o.employee_id
    WHERE o.company_id = ? AND o.date BETWEEN ? AND ? AND o.status IN ('menunggu', 'disetujui')${ent} GROUP BY o.employee_id`, c.user.company_id, week, addDays(week, 6), ...entArgs)
  push({ id: 'lembur-batas', category: 'lembur', severity: 'kritis', title: 'Lembur minggu ini melewati 18 jam', link: '/admin/lembur', due_date: null,
    affected_count: weekly.filter((r) => Number(r.m) > OVERTIME_WEEK_LIMIT).length, detail: 'UU 27/2026: lembur maks. 4 jam sehari dan 18 jam seminggu.' })
  push({ id: 'lembur-dekat', category: 'lembur', severity: 'peringatan', title: 'Lembur minggu ini mendekati 18 jam', link: '/admin/lembur', due_date: null,
    affected_count: weekly.filter((r) => Number(r.m) >= 16 * 60 && Number(r.m) <= OVERTIME_WEEK_LIMIT).length, detail: 'Sisa kuota lembur minggu ini 2 jam atau kurang.' })
  const noConsent = Number((await first(c, `SELECT COUNT(*) n FROM overtime_requests o JOIN employees e ON e.id = o.employee_id
    WHERE o.company_id = ? AND o.status = 'menunggu' AND o.employee_consent = 0${ent}`, c.user.company_id, ...entArgs))?.n ?? 0)
  push({ id: 'lembur-persetujuan', category: 'lembur', severity: 'peringatan', title: 'Pengajuan lembur tanpa persetujuan karyawan', link: '/admin/persetujuan', due_date: null,
    affected_count: noConsent, detail: 'Lembur memerlukan persetujuan karyawan; pengajuan ini tidak bisa disetujui sebelum persetujuan dicatat.' })

  // Upah: dasar = gaji pokok + tunjangan tetap.
  const wages = await all(c, `SELECT e.id, COALESCE(SUM(CASE WHEN p.code IN ('GAJI_POKOK', 'TUNJ_TETAP') THEN i.amount END), 0) base, e.bank_account_enc
    FROM employees e LEFT JOIN employee_pay_items i ON i.employee_id = e.id LEFT JOIN pay_components p ON p.id = i.component_id
    WHERE e.company_id = ? AND ${ACTIVE} AND e.employment_type IN ('PKWTT', 'PKWT')${ent} GROUP BY e.id`, c.user.company_id, ...entArgs)
  if (company.umk === null || company.umk === undefined) {
    items.push({ id: 'upah-umk', category: 'upah', severity: 'info', title: 'UMK belum diisi', link: '/admin/pengaturan', due_date: null, affected_count: 1,
      detail: 'Isi UMK di pengaturan perusahaan agar radar bisa memeriksa upah minimum dan batas bawah BPJS Kesehatan.' })
  } else {
    push({ id: 'upah-bawah-umk', category: 'upah', severity: 'kritis', title: 'Upah di bawah UMK', link: '/admin/karyawan', due_date: null,
      affected_count: wages.filter((w) => Number(w.base) > 0 && Number(w.base) < Number(company.umk)).length,
      detail: `Gaji pokok + tunjangan tetap di bawah UMK ${rp(Number(company.umk))}. Periksa kembali, termasuk pengecualian yang berlaku.` })
  }
  push({ id: 'upah-kosong', category: 'upah', severity: 'peringatan', title: 'Komponen gaji belum diisi', link: '/admin/karyawan', due_date: null,
    affected_count: wages.filter((w) => Number(w.base) === 0).length, detail: 'Karyawan tanpa gaji pokok/tunjangan tetap akan bergaji nol di payroll.' })
  push({ id: 'upah-rekening', category: 'upah', severity: 'peringatan', title: 'Rekening bank belum diisi', link: '/admin/karyawan', due_date: null,
    affected_count: wages.filter((w) => !w.bank_account_enc).length, detail: 'Berkas transfer bank tidak bisa memuat karyawan tanpa rekening.' })

  // Tenggat setoran: hanya bila perusahaan sudah memakai payroll.
  const usesPayroll = await first(c, 'SELECT id FROM payroll_runs WHERE company_id = ? LIMIT 1', c.user.company_id)
  if (usesPayroll) {
    const holidays = new Set((await all(c, 'SELECT date FROM holidays WHERE company_id = ? AND date >= ?', c.user.company_id, today)).map((r) => String(r.date)))
    const staff = wages.length
    const thisMonth = today.slice(0, 7)
    const previous = addMonths(thisMonth + '-01', -1).slice(0, 7)
    const after = (masa: string) => addMonths(masa + '-01', 1).slice(0, 7)
    // Masa bulan lalu jatuh tempo bulan ini; setelah tenggatnya lewat, tampilkan masa bulan ini.
    const taxMasa = today.slice(8) > '20' ? thisMonth : previous
    const setor = nextWorkday(`${after(taxMasa)}-15`, holidays)
    const lapor = nextWorkday(`${after(taxMasa)}-20`, holidays)
    const paying = today <= setor
    const tkMasa = today.slice(8) > '15' ? thisMonth : previous
    const bpjsTk = `${after(tkMasa)}-15`
    const kesMonth = today.slice(8) > '10' ? after(thisMonth) : thisMonth
    items.push({ id: 'pajak-pph21', category: 'pajak', severity: severityByDays(paying ? setor : lapor, today), link: '/admin/pajak', due_date: paying ? setor : lapor, affected_count: staff,
      title: `${paying ? 'Setor' : 'Lapor SPT Masa'} PPh 21 masa ${taxMasa}`,
      detail: `PMK 81/2024: setor paling lambat tanggal 15 bulan berikutnya (${setor}), lapor SPT Masa paling lambat tanggal 20 (${lapor}). Tenggat pada hari libur bergeser ke hari kerja berikutnya.` })
    items.push({ id: 'bpjs-tk', category: 'bpjs', severity: severityByDays(bpjsTk, today), title: `Iuran BPJS Ketenagakerjaan bulan ${tkMasa}`, link: '/admin/laporan', due_date: bpjsTk, affected_count: staff,
      detail: 'Iuran JHT, JKK, JKM, dan JP dibayar paling lambat tanggal 15 bulan berikutnya; keterlambatan dikenai denda 2% per bulan.' })
    items.push({ id: 'bpjs-kes', category: 'bpjs', severity: severityByDays(`${kesMonth}-10`, today), title: `Iuran BPJS Kesehatan bulan ${kesMonth}`, link: '/admin/laporan', due_date: `${kesMonth}-10`, affected_count: staff,
      detail: 'Iuran Jaminan Kesehatan pekerja penerima upah dibayar pemberi kerja paling lambat tanggal 10 setiap bulan.' })
    const prevRun = await first(c, "SELECT status FROM payroll_runs WHERE company_id = ? AND period = ?", c.user.company_id, previous)
    if (!prevRun || !['dikunci', 'dibayar'].includes(String(prevRun.status))) {
      items.push({ id: 'pajak-payroll', category: 'pajak', severity: 'peringatan', title: `Payroll ${previous} belum dikunci`, link: '/admin/penggajian', due_date: setor, affected_count: staff,
        detail: 'Rekap bukti potong PPh 21 dan laporan BPJS diambil dari payroll yang sudah dikunci.' })
    }
  }
  const noNik = Number((await first(c, `SELECT COUNT(*) n FROM employees e WHERE e.company_id = ? AND ${ACTIVE} AND e.nik_enc IS NULL${ent}`, c.user.company_id, ...entArgs))?.n ?? 0)
  push({ id: 'pajak-nik', category: 'pajak', severity: 'peringatan', title: 'NIK karyawan belum diisi', link: '/admin/karyawan', due_date: null, affected_count: noNik,
    detail: 'NIK dipakai sebagai NPWP pada bukti potong PPh 21 dan untuk pendaftaran BPJS.' })

  // Data pribadi (UU 27/2022 PDP)
  const staleUsers = Number((await first(c, `SELECT COUNT(*) n FROM users u JOIN employees e ON e.id = u.employee_id
    WHERE u.company_id = ? AND u.active = 1 AND e.status IN ('resign', 'phk')${ent}`, c.user.company_id, ...entArgs))?.n ?? 0)
  push({ id: 'data-akun', category: 'data_pribadi', severity: 'kritis', title: 'Akun masih aktif untuk karyawan yang sudah keluar', link: '/admin/offboarding', due_date: null,
    affected_count: staleUsers, detail: 'Nonaktifkan akun dan cabut token agar mantan karyawan tidak bisa mengakses data.' })
  const leavers = Number((await first(c, `SELECT COUNT(*) n FROM employees e WHERE e.company_id = ? AND e.status IN ('resign', 'phk')${ent}`, c.user.company_id, ...entArgs))?.n ?? 0)
  push({ id: 'data-retensi', category: 'data_pribadi', severity: 'info', title: 'Tetapkan masa simpan data mantan karyawan', link: '/admin/karyawan', due_date: null, affected_count: leavers,
    detail: 'UU PDP meminta data disimpan sesuai keperluan; dokumen perpajakan wajib disimpan 10 tahun (UU KUP). Hapus data lain yang tidak lagi diperlukan.' })

  if (!entity) {
    // UU 27/2022 PDP: permintaan subjek data dan pemberitahuan kegagalan pelindungan paling lambat 3 × 24 jam.
    const open = await all(c, "SELECT due_date FROM privacy_requests WHERE company_id = ? AND status != 'ditangani' ORDER BY due_date", c.user.company_id)
    push({ id: 'data-permintaan', category: 'data_pribadi', severity: open.some((r) => String(r.due_date) < today) ? 'kritis' : 'peringatan', link: '/admin/privasi',
      title: 'Permintaan subjek data belum ditangani', due_date: open[0] ? String(open[0].due_date) : null, affected_count: open.length,
      detail: 'Akses, perbaikan, dan penarikan persetujuan perlu dipenuhi paling lambat 3 × 24 jam.' })
    const incidents = await all(c, 'SELECT detected_at FROM data_incidents WHERE company_id = ? AND notified_at IS NULL ORDER BY detected_at', c.user.company_id)
    push({ id: 'data-insiden', category: 'data_pribadi', severity: 'kritis', link: '/admin/privasi', affected_count: incidents.length,
      title: 'Insiden data belum diberitahukan', due_date: incidents[0] ? addDays(String(incidents[0].detected_at).slice(0, 10), 3) : null,
      detail: 'Kegagalan pelindungan data wajib diberitahukan tertulis kepada subjek data dan lembaga paling lambat 3 × 24 jam.' })
  }

  return items.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
}

// ---------- Tanya Vana ----------

interface Source { label: string; link: string }
interface Proposal { id: string; label: string; kind: string; summary: string }
interface Answer { content: string; sources: Source[]; actions: Proposal[] }

const messageRow = (r: Row) => ({
  id: r.id, role: r.role, content: r.content, sources: JSON.parse(String(r.sources_json)), proposed_actions: JSON.parse(String(r.actions_json)), created_at: r.created_at,
})

async function propose(c: Ctx, kind: string, label: string, summary: string, payload: Row): Promise<Proposal> {
  const id = crypto.randomUUID()
  await run(c, 'INSERT INTO assistant_actions (id, company_id, user_id, kind, label, summary, payload_json, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, c.user.company_id, c.user.id, kind, label, summary, JSON.stringify(payload), jakartaStamp(Date.now() + 86_400_000), now())
  return { id, label, kind, summary }
}

/** Mencocokkan topik pertanyaan; data selalu dibatasi hak akses penanya. */
export async function answer(c: Ctx, question: string): Promise<Answer> {
  const q = question.toLowerCase()
  const me = c.user.employee_id
  const admin = isAdmin(c)
  const app = c.user.role === 'karyawan' || c.user.role === 'manajer'
  const today = jakartaDate()

  // Pertanyaan tentang aturan ("berapa lama cuti melahirkan menurut peraturan?") dijawab dari Peraturan Perusahaan dulu.
  if (/aturan|ketentuan|peraturan|pasal|kebijakan|\bsop\b|bolehkah|apakah boleh/.test(q)) {
    const policy = await policyAnswer(c, question, app).catch(() => null)
    if (policy) return policy
  }

  if (/kontrak|pkwt/.test(q) && (admin || c.user.role === 'manajer')) {
    const scope = employeeScope(c)
    const until = addDays(today, 60)
    const rows = await all(c, `SELECT k.end_date, e.full_name FROM contracts k JOIN employees e ON e.id = k.employee_id WHERE k.company_id = ? AND ${ACTIVE} AND ${scope.sql}
      AND k.type = 'PKWT' AND k.end_date BETWEEN ? AND ? AND k.start_date = (SELECT MAX(start_date) FROM contracts WHERE employee_id = k.employee_id) ORDER BY k.end_date`,
    c.user.company_id, ...scope.args, today, until)
    if (!rows.length) return { content: `Tidak ada kontrak PKWT dalam cakupan Anda yang berakhir sampai **${until}**.`, sources: [{ label: 'Daftar kontrak', link: '/admin/kontrak' }], actions: [] }
    const summary = `Tambahkan pengingat di notifikasi Anda untuk meninjau ${rows.length} kontrak PKWT yang berakhir sampai ${until}.`
    return {
      content: `Ada **${rows.length} kontrak PKWT** yang berakhir dalam 60 hari:\n\n${rows.map((r) => `- ${md(r.full_name)}: ${String(r.end_date)}`).join('\n')}`,
      sources: [{ label: 'Daftar kontrak', link: '/admin/kontrak' }],
      actions: [await propose(c, 'contract_reminder', 'Buat pengingat tinjauan kontrak', summary, { count: rows.length, until })],
    }
  }

  if (/radar|patuh|kepatuhan|compliance|tenggat|jatuh tempo/.test(q) && admin) {
    const items = await complianceItems(c)
    const count = (s: Severity) => items.filter((i) => i.severity === s).length
    return {
      content: `Radar kepatuhan: **${count('kritis')} kritis**, ${count('peringatan')} peringatan, ${count('info')} info.` +
        (items.length ? `\n\n${items.slice(0, 3).map((i) => `- ${md(i.title)} (${i.affected_count})${i.due_date ? `, tenggat ${i.due_date}` : ''}`).join('\n')}` : ''),
      sources: [{ label: 'Radar kepatuhan', link: '/admin/radar' }], actions: [],
    }
  }

  if (/cuti|libur|izin/.test(q)) {
    if (!me) {
      const pending = Number((await first(c, "SELECT COUNT(*) n FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE e.company_id = ? AND l.status = 'menunggu'", c.user.company_id))?.n ?? 0)
      return { content: `Ada **${pending} pengajuan cuti** yang menunggu keputusan.`, sources: [{ label: 'Pengajuan cuti', link: '/admin/cuti' }], actions: [] }
    }
    const employee = (await first(c, 'SELECT * FROM employees WHERE id = ?', me))!
    const names = new Map((await all(c, 'SELECT id, name FROM leave_types WHERE company_id = ?', c.user.company_id)).map((t) => [String(t.id), String(t.name)]))
    const rows = await balances(c, employee, Number(today.slice(0, 4)))
    return {
      content: rows.length
        ? `Saldo cuti Anda tahun ${today.slice(0, 4)}:\n\n${rows.map((b) => `- ${md(names.get(String(b.leave_type_id)))}: sisa **${b.remaining} hari** (hak ${b.entitled}, terpakai ${b.used}${b.pending ? `, menunggu ${b.pending}` : ''})`).join('\n')}`
        : 'Belum ada jenis cuti berkuota yang tercatat untuk organisasi Anda.',
      sources: [{ label: 'Saldo cuti', link: app ? '/app/cuti' : '/admin/cuti' }], actions: [],
    }
  }

  if (/gaji|slip|potong|bpjs|pph|pajak|thp/.test(q)) {
    if (!me) return { content: 'Akun Anda tidak terhubung ke data karyawan, jadi tidak punya slip gaji. Ringkasan payroll ada di menu Penggajian.', sources: [{ label: 'Penggajian', link: '/admin/penggajian' }], actions: [] }
    const slips = await all(c, `SELECT s.* FROM payslips s JOIN payroll_runs r ON r.id = s.run_id WHERE s.employee_id = ? AND r.status IN ('dikunci', 'dibayar')
      ORDER BY s.period DESC LIMIT 2`, me)
    if (!slips.length) return { content: 'Belum ada slip gaji yang dikunci untuk Anda.', sources: [{ label: 'Slip gaji', link: app ? '/app/slip-gaji' : '/admin/penggajian' }], actions: [] }
    const deductions = (s: Row) => (JSON.parse(String(s.lines_json)) as { name: string; kind: string; amount: number }[]).filter((l) => l.kind === 'potongan')
    const total = (s: Row) => deductions(s).reduce((t, l) => t + l.amount, 0)
    const [last, prev] = slips
    let compare = ''
    if (prev) {
      const diff = total(last) - total(prev)
      const before = new Map(deductions(prev).map((l) => [l.name, l.amount]))
      const changed = deductions(last).filter((l) => l.amount !== (before.get(l.name) ?? 0)).map((l) => `${md(l.name)} ${rp(before.get(l.name) ?? 0)} → ${rp(l.amount)}`)
      compare = `\n\nDibanding ${String(prev.period)}, potongan ${diff === 0 ? 'sama' : diff > 0 ? `naik ${rp(diff)}` : `turun ${rp(-diff)}`}.` +
        (changed.length ? ` Perubahan: ${changed.join('; ')}.` : '')
    }
    return {
      content: `Slip **${String(last.period)}**: gaji bersih **${rp(Number(last.net))}**, total potongan ${rp(total(last))}.\n\n` +
        deductions(last).map((l) => `- ${md(l.name)}: ${rp(l.amount)}`).join('\n') + compare +
        '\n\nPenjelasan setiap baris ada di rincian slip.',
      sources: [{ label: 'Rincian slip gaji', link: app ? '/app/slip-gaji' : '/admin/penggajian' }], actions: [],
    }
  }

  if (/lembur/.test(q) && me) {
    const week = weekStart(today)
    const rows = await all(c, `SELECT status, SUM(minutes) m FROM overtime_requests WHERE employee_id = ? AND date BETWEEN ? AND ? GROUP BY status`, me, week, addDays(week, 6))
    const sum = (s: string) => Number(rows.find((r) => r.status === s)?.m ?? 0)
    return {
      content: `Lembur Anda minggu ini (mulai ${week}): disetujui **${hours(sum('disetujui'))} jam**, menunggu ${hours(sum('menunggu'))} jam. Batas UU 27/2026: 4 jam sehari dan 18 jam seminggu.`,
      sources: [{ label: 'Pengajuan lembur', link: app ? '/app/layanan' : '/admin/lembur' }], actions: [],
    }
  }

  if (/hadir|absen|telat|terlambat|masuk|presensi/.test(q) && me) {
    const month = today.slice(0, 7)
    const r = await first(c, `SELECT COUNT(*) days, SUM(CASE WHEN late_minutes > 0 THEN 1 ELSE 0 END) late, COALESCE(SUM(late_minutes), 0) minutes
      FROM attendance WHERE employee_id = ? AND date LIKE ? AND check_in_at IS NOT NULL`, me, `${month}-%`)
    return {
      content: `Kehadiran Anda bulan ${month}: hadir **${Number(r?.days ?? 0)} hari**, terlambat ${Number(r?.late ?? 0)} kali (total ${Number(r?.minutes ?? 0)} menit).`,
      sources: [{ label: 'Kehadiran', link: app ? '/app/kehadiran' : '/admin/kehadiran' }], actions: [],
    }
  }

  // Pertanyaan lain: cari di Peraturan Perusahaan (kutipan, atau jawaban AI bila Pemilik menyalakannya).
  const policy = await policyAnswer(c, question, app).catch(() => null)
  if (policy) return policy

  const topics = ['saldo cuti', 'slip gaji dan potongan', 'kehadiran bulan ini', 'lembur minggu ini', 'isi Peraturan Perusahaan']
  if (admin || c.user.role === 'manajer') topics.push('kontrak yang akan berakhir')
  if (admin) topics.push('radar kepatuhan')
  return {
    content: `Maaf, saya belum mengenali pertanyaan itu. Saat ini saya bisa membantu soal: ${topics.join(', ')}. Contoh: "Berapa sisa cuti saya?"`,
    sources: [{ label: 'Kehadiran', link: app ? '/app/kehadiran' : '/admin/kehadiran' }], actions: [],
  }
}

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

export const assistantRoutes: Route[] = [
  {
    method: 'GET', path: '/compliance/items', roles: ADMIN,
    handler: async (c) => list(c, await complianceItems(c)),
  },
  {
    method: 'GET', path: '/assistant/history',
    handler: async (c) => list(c, (await all(c, `SELECT * FROM (SELECT *, rowid r FROM assistant_messages WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100)
      ORDER BY created_at, r`, c.user.id)).map(messageRow)),
  },
  // Jawaban dikirim sebagai text/event-stream: beberapa frame delta lalu satu frame done berisi pesan lengkap.
  {
    method: 'POST', path: '/assistant/messages',
    async handler(c) {
      const content = textField(await body(c), 'content', 2000)
      const reply = await answer(c, content)
      const at = now()
      await run(c, 'INSERT INTO assistant_messages (id, company_id, user_id, role, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(), c.user.company_id, c.user.id, 'user', content, at)
      const message = { id: crypto.randomUUID(), role: 'assistant', content: reply.content, sources: reply.sources, proposed_actions: reply.actions, created_at: at }
      await run(c, 'INSERT INTO assistant_messages (id, company_id, user_id, role, content, sources_json, actions_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        message.id, c.user.company_id, c.user.id, 'assistant', reply.content, JSON.stringify(reply.sources), JSON.stringify(reply.actions), at)
      const deltas = (reply.content.match(/\S+\s*/g) ?? []).map((text) => frame('delta', { text }))
      return new Response(deltas.join('') + frame('done', message), {
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' },
      })
    },
  },
  // Usulan hanya dijalankan setelah pemiliknya menekan Setujui. Idempotency-Key = ID usulan.
  {
    method: 'POST', path: '/assistant/actions/:id/approve',
    handler: (c) => idempotent(c, async () => {
      const action = await first(c, 'SELECT * FROM assistant_actions WHERE id = ? AND user_id = ?', c.params.id, c.user.id) ?? notFound('Usulan')
      if (action.status === 'disetujui') return { status: 'disetujui' }
      if (Date.parse(String(action.expires_at)) <= Date.now()) fail(409, 'usulan_kedaluwarsa', 'Usulan sudah kedaluwarsa. Tanyakan ulang ke Vana.')
      if (action.kind === 'contract_reminder') {
        if (!isAdmin(c) && c.user.role !== 'manajer') fail(403, 'dilarang', 'Anda tidak punya akses ke data kontrak.')
        await notify(c, [c.user.id], 'Pengingat: tinjau kontrak', String(action.summary), '/admin/kontrak')
      } else fail(422, 'usulan_tidak_dikenal', 'Jenis usulan tidak dikenal.')
      await run(c, "UPDATE assistant_actions SET status = 'disetujui' WHERE id = ?", action.id)
      return { status: 'disetujui' }
    }),
  },
]

