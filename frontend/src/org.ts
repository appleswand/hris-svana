import type { OrgType } from './types'

/** Jenis organisasi pengguna; menentukan modul yang disarankan dan istilah menu. */
export const ORG_LABELS: Record<OrgType, string> = { umum: 'Umum', pt_cv: 'PT/CV (dagang, jasa, ritel, F&B)', koperasi: 'Koperasi', yayasan: 'Yayasan, perkumpulan, lembaga sosial',
  sekolah: 'Sekolah atau pesantren', klinik: 'Klinik atau layanan kesehatan', kontraktor: 'Kontraktor atau usaha berbasis proyek' }
