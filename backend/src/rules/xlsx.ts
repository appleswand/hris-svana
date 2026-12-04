// Pembaca XLSX minimal tanpa library: buka ZIP, baca lembar pertama, kembalikan baris sebagai teks.
// shortcut: tidak membaca rumus, gaya, atau lembar selain yang pertama; ganti dengan library bila impor makin rumit.

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function unzip(buffer: ArrayBuffer, wanted: (name: string) => boolean) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('Berkas bukan XLSX yang valid.')
  const files = new Map<string, string>()
  let p = view.getUint32(eocd + 16, true)
  for (let n = view.getUint16(eocd + 10, true); n > 0; n--) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('Berkas XLSX rusak.')
    const method = view.getUint16(p + 10, true)
    const size = view.getUint32(p + 20, true)
    const nameLength = view.getUint16(p + 28, true)
    const local = view.getUint32(p + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength))
    if (wanted(name)) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const raw = bytes.subarray(start, start + size)
      files.set(name, new TextDecoder().decode(method === 0 ? raw : await inflateRaw(raw)))
    }
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
  }
  return files
}

const decode = (xml: string) => xml
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, '&')

const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('')

function columnIndex(ref: string) {
  let index = 0
  for (const char of ref.replace(/\d+$/, '')) index = index * 26 + char.charCodeAt(0) - 64
  return index - 1
}

export async function readFirstSheet(buffer: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buffer, (name) => name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
  const sheets = [...files.keys()].filter((name) => name.startsWith('xl/worksheets/'))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
  if (!sheets.length) throw new Error('Lembar kerja tidak ditemukan di berkas XLSX.')
  const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]))
  const rows: string[][] = []
  for (const row of files.get(sheets[0])!.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowNumber = Number(/\br="(\d+)"/.exec(row[1])?.[1] ?? rows.length + 1)
    const cells: string[] = []
    for (const cell of row[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1]
      const body = cell[2] ?? ''
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1]
      const type = /\bt="(\w+)"/.exec(attrs)?.[1]
      const value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ''
      const text = type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? texts(body) : decode(value)
      cells[ref ? columnIndex(ref) : cells.length] = text.trim()
    }
    rows[rowNumber - 1] = Array.from(cells, (value) => value ?? '')
  }
  return Array.from(rows, (row) => row ?? [])
}

/** Tanggal Excel disimpan sebagai angka seri (hari sejak 1899-12-30). */
export function excelDate(value: string) {
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10)
  if (/^\d+(\.\d+)?$/.test(value)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86_400_000).toISOString().slice(0, 10)
  return value
}
