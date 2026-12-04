// Iuran BPJS Ketenagakerjaan & Kesehatan untuk pekerja penerima upah.
// Tarif tetap ada di kode; batas upah (yang berubah tiap tahun) diambil dari tabel rule_values.

export interface BpjsInput {
  base: number        // upah dasar: komponen pendapatan yang ditandai bpjs_base
  jkkRate: number     // 0.0024 – 0.0174 sesuai tingkat risiko perusahaan
  jpCap: number       // batas upah Jaminan Pensiun
  kesCap: number      // batas upah BPJS Kesehatan
  umk: number | null  // batas bawah upah BPJS Kesehatan bila diisi
}

export interface Bpjs {
  jht_company: number; jht_employee: number; jkk: number; jkm: number
  jp_company: number; jp_employee: number; kes_company: number; kes_employee: number
  jp_base: number; kes_base: number
}

export const NO_BPJS: Bpjs = {
  jht_company: 0, jht_employee: 0, jkk: 0, jkm: 0, jp_company: 0, jp_employee: 0, kes_company: 0, kes_employee: 0, jp_base: 0, kes_base: 0,
}

const pct = (base: number, rate: number) => Math.round(base * rate)

export function bpjs({ base, jkkRate, jpCap, kesCap, umk }: BpjsInput): Bpjs {
  const jp_base = Math.min(base, jpCap)
  const kes_base = Math.min(Math.max(base, umk ?? 0), kesCap)
  return {
    jht_company: pct(base, 0.037), jht_employee: pct(base, 0.02),
    jkk: pct(base, jkkRate), jkm: pct(base, 0.003),
    jp_company: pct(jp_base, 0.02), jp_employee: pct(jp_base, 0.01),
    kes_company: pct(kes_base, 0.04), kes_employee: pct(kes_base, 0.01),
    jp_base, kes_base,
  }
}

export const companyTotal = (b: Bpjs) => b.jht_company + b.jkk + b.jkm + b.jp_company + b.kes_company
export const employeeTotal = (b: Bpjs) => b.jht_employee + b.jp_employee + b.kes_employee
