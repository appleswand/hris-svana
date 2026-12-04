// PPh 21 pegawai tetap: TER bulanan (PP 58/2023, PMK 168/2023) dan tarif Pasal 17 (UU HPP).
// Angka disalin dari Lampiran PP 58/2023. Ubah di sini bila aturan berubah.

export type TerCategory = 'A' | 'B' | 'C'

// [batas atas penghasilan bruto bulanan (inklusif), tarif %]; baris terakhir = di atasnya.
const TER: Record<TerCategory, [number, number][]> = {
  A: [
    [5_400_000, 0], [5_650_000, 0.25], [5_950_000, 0.5], [6_300_000, 0.75], [6_750_000, 1], [7_500_000, 1.25],
    [8_550_000, 1.5], [9_650_000, 1.75], [10_050_000, 2], [10_350_000, 2.25], [10_700_000, 2.5], [11_050_000, 3],
    [11_600_000, 3.5], [12_500_000, 4], [13_750_000, 5], [15_100_000, 6], [16_950_000, 7], [19_750_000, 8],
    [24_150_000, 9], [26_450_000, 10], [28_000_000, 11], [30_050_000, 12], [32_400_000, 13], [35_400_000, 14],
    [39_100_000, 15], [43_850_000, 16], [47_800_000, 17], [51_400_000, 18], [56_300_000, 19], [62_200_000, 20],
    [68_600_000, 21], [77_500_000, 22], [89_000_000, 23], [103_000_000, 24], [125_000_000, 25], [157_000_000, 26],
    [206_000_000, 27], [337_000_000, 28], [454_000_000, 29], [550_000_000, 30], [695_000_000, 31], [910_000_000, 32],
    [1_400_000_000, 33], [Infinity, 34],
  ],
  B: [
    [6_200_000, 0], [6_500_000, 0.25], [6_850_000, 0.5], [7_300_000, 0.75], [9_200_000, 1], [10_750_000, 1.5],
    [11_250_000, 2], [11_600_000, 2.5], [12_600_000, 3], [13_600_000, 4], [14_950_000, 5], [16_400_000, 6],
    [18_450_000, 7], [21_850_000, 8], [26_000_000, 9], [27_700_000, 10], [29_350_000, 11], [31_450_000, 12],
    [33_950_000, 13], [37_100_000, 14], [41_100_000, 15], [45_800_000, 16], [49_500_000, 17], [53_800_000, 18],
    [58_500_000, 19], [64_000_000, 20], [71_000_000, 21], [80_000_000, 22], [93_000_000, 23], [109_000_000, 24],
    [129_000_000, 25], [163_000_000, 26], [211_000_000, 27], [374_000_000, 28], [459_000_000, 29], [555_000_000, 30],
    [704_000_000, 31], [957_000_000, 32], [1_405_000_000, 33], [Infinity, 34],
  ],
  C: [
    [6_600_000, 0], [6_950_000, 0.25], [7_350_000, 0.5], [7_800_000, 0.75], [8_850_000, 1], [9_800_000, 1.25],
    [10_950_000, 1.5], [11_200_000, 1.75], [12_050_000, 2], [12_950_000, 3], [14_150_000, 4], [15_550_000, 5],
    [17_050_000, 6], [19_500_000, 7], [22_700_000, 8], [26_600_000, 9], [28_100_000, 10], [30_100_000, 11],
    [32_600_000, 12], [35_400_000, 13], [38_900_000, 14], [43_000_000, 15], [47_400_000, 16], [51_200_000, 17],
    [55_800_000, 18], [60_400_000, 19], [66_700_000, 20], [74_500_000, 21], [83_200_000, 22], [95_600_000, 23],
    [110_000_000, 24], [134_000_000, 25], [169_000_000, 26], [221_000_000, 27], [390_000_000, 28], [463_000_000, 29],
    [561_000_000, 30], [709_000_000, 31], [965_000_000, 32], [1_419_000_000, 33], [Infinity, 34],
  ],
}

const PTKP_STATUS = /^(TK|K)\/([0-3])$/

export function parsePtkp(status: string): { married: boolean; dependents: number } | null {
  const match = PTKP_STATUS.exec(status.trim().toUpperCase())
  return match ? { married: match[1] === 'K', dependents: Number(match[2]) } : null
}

export function ptkpAmount(status: string): number | null {
  const parsed = parsePtkp(status)
  return parsed ? 54_000_000 + 4_500_000 * ((parsed.married ? 1 : 0) + parsed.dependents) : null
}

export function terCategory(status: string): TerCategory | null {
  const parsed = parsePtkp(status)
  if (!parsed) return null
  const total = (parsed.married ? 1 : 0) + parsed.dependents // TK/0=0, TK/1=K/0=1, TK/2=K/1=2, TK/3=K/2=3, K/3=4
  return total <= 1 ? 'A' : total <= 3 ? 'B' : 'C'
}

export function terRate(category: TerCategory, monthlyGross: number): number {
  return TER[category].find(([upper]) => monthlyGross <= upper)![1]
}

export function terTax(category: TerCategory, monthlyGross: number): number {
  return Math.floor(monthlyGross * terRate(category, monthlyGross) / 100)
}

// Tarif Pasal 17 ayat (1) huruf a (UU HPP).
const PASAL17: [number, number][] = [[60_000_000, 5], [250_000_000, 15], [500_000_000, 25], [5_000_000_000, 30], [Infinity, 35]]

export function pasal17(pkp: number): number {
  let tax = 0
  let lower = 0
  for (const [upper, rate] of PASAL17) {
    if (pkp <= lower) break
    tax += (Math.min(pkp, upper) - lower) * rate / 100
    lower = upper
  }
  return Math.floor(tax)
}

export interface AnnualInput { grossYear: number; months: number; pensionYear: number; ptkpStatus: string }

export function annualTax({ grossYear, months, pensionYear, ptkpStatus }: AnnualInput) {
  const jobCost = Math.min(Math.floor(grossYear * 0.05), 500_000 * months)
  const neto = grossYear - jobCost - pensionYear
  const ptkp = ptkpAmount(ptkpStatus) ?? 54_000_000
  const pkp = Math.max(0, Math.floor((neto - ptkp) / 1000) * 1000)
  return { jobCost, neto, ptkp, pkp, tax: pasal17(pkp) }
}
