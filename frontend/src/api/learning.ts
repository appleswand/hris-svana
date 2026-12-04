import { endpoint } from './client'
import { courses, enrollments } from '../mocks/phase3'
import type { Enrollment, LearningMaterial } from '../types/draft/phase3'

export const getLearning = (employee_id: string) =>
  endpoint('/learning/catalog', () => ({
    courses: structuredClone(courses),
    enrollments: structuredClone(enrollments.filter((r) => r.employee_id === employee_id)),
    recommendations: [
      { course_id: courses[0].id, reason: 'Orientasi mendukung kompetensi pendampingan program.' },
    ],
  }))
export const getMaterial = (id: string) =>
  endpoint<LearningMaterial>('/courses/' + id + '/material', () => {
    const course = courses.find((r) => r.id === id)
    if (!course) throw new Error('Kursus tidak tersedia.')
    return {
      url: {
        video: '/belajar/orientasi.mp4',
        scorm: '/belajar/simulasi.html',
        dokumen: '/belajar/panduan.html',
        kuis: null,
      }[course.kind],
      question: course.kind === 'kuis' ? 'Siapa yang mengoordinasikan persiapan kelas warga?' : null,
      options: course.kind === 'kuis' ? ['Koordinator program', 'Pengunjung'] : [],
    }
  })
export const enroll = (course_id: string, employee_id: string) =>
  endpoint(
    '/enrollments',
    () => {
      const existing = enrollments.find((r) => r.course_id === course_id && r.employee_id === employee_id)
      if (existing) return existing
      const row: Enrollment = {
        id: crypto.randomUUID(),
        course_id,
        employee_id,
        progress: 0,
        status: 'berjalan',
        certificate_url: null,
        recommended_reason:
          course_id === courses[0].id ? 'Orientasi mendukung kompetensi pendampingan program.' : null,
      }
      enrollments.push(row)
      return row
    },
    'POST',
    { course_id },
  )
export const completeCourse = (id: string, answer?: string) =>
  endpoint(
    '/enrollments/' + id + '/complete',
    () => {
      const row = enrollments.find((r) => r.id === id)
      const course = courses.find((c) => c.id === row?.course_id)
      if (!row || !course) throw new Error('Pendaftaran tidak tersedia.')
      if (course.kind === 'kuis' && answer !== 'Koordinator program')
        throw new Error('Jawaban belum tepat. Baca pertanyaan dan coba lagi.')
      if (row.status !== 'selesai') {
        row.progress = 100
        row.status = 'selesai'
        row.certificate_url = URL.createObjectURL(
          new Blob(['Sertifikat demo HRIS Svana\nKursus: ' + course.title + '\nNomor: ' + row.id], {
            type: 'text/plain;charset=utf-8',
          }),
        )
      }
      return row
    },
    'POST',
    { answer },
  )
