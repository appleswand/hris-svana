import { collectPages, endpoint, useMock } from './client'
import { announcements, surveys, surveyResults, kudos, grievances } from '../mocks/phase3'
import type { Grievance } from '../types/draft/phase3'
export const getEngagement = () =>
  endpoint('/engagement', () => structuredClone({ announcements, surveys, kudos }))
export const announce = (title: string, body: string) =>
  endpoint(
    '/announcements',
    () => {
      announcements.unshift({ id: crypto.randomUUID(), title, body, created_at: new Date().toISOString() })
    },
    'POST',
    { title, body },
  )
export const createSurvey = (title: string, questions: string[], anonymous: boolean) =>
  endpoint(
    '/surveys',
    () => {
      if (!questions.length) throw new Error('Isi setidaknya satu pertanyaan.')
      const survey = { id: crypto.randomUUID(), title, questions, anonymous }
      surveys.unshift(survey)
      surveyResults.push({
        survey_id: survey.id,
        response_rate: 0,
        enps: null,
        by_question: questions.map((question) => ({ question, average: null })),
      })
    },
    'POST',
    { title, questions, anonymous },
  )
async function anonymousPost<T>(path: string, body: object): Promise<T> {
  const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
  const response = await fetch(base + '/api/v1' + path, {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Pengiriman anonim gagal. Coba lagi.')
  return (response.status === 204 ? undefined : await response.json()) as T
}
export async function respondSurvey(id: string, answers: number[], anonymous: boolean) {
  const path = '/surveys/' + id + '/responses'
  if (anonymous && !useMock) return anonymousPost<void>(path, { answers })
  return endpoint(
    path,
    () => {
      const s = surveys.find((r) => r.id === id)
      if (
        !s ||
        answers.length !== s.questions.length ||
        answers.some((a) => !Number.isInteger(a) || a < 0 || a > 10)
      )
        throw new Error('Jawab semua pertanyaan pada skala 0–10.')
      // Respons agregat contoh dari API demo.
      const result = surveyResults.find((r) => r.survey_id === id)!
      Object.assign(result, {
        response_rate: 80,
        enps: 40,
        by_question: s.questions.map((question) => ({ question, average: 8 })),
      })
    },
    'POST',
    { answers },
  )
}
export const getSurveyResult = (id: string) =>
  endpoint('/surveys/' + id + '/results', () =>
    structuredClone(surveyResults.find((r) => r.survey_id === id) ?? null),
  )
export const giveKudos = (from_id: string, to_id: string, message: string, value_tag: string) =>
  endpoint(
    '/kudos',
    () => {
      kudos.unshift({ id: crypto.randomUUID(), from_id, to_id, message, value_tag })
    },
    'POST',
    { to_id, message, value_tag },
  )
export async function submitGrievance(category: string, message: string) {
  if (!useMock) return anonymousPost<{ id: string }>('/grievances', { category, message })
  const row: Grievance = { id: crypto.randomUUID(), category, message, status: 'diterima', reply: null }
  grievances.unshift(row)
  return { id: row.id }
}
export const getGrievances = () => collectPages('/grievances', () => structuredClone(grievances))
export const replyGrievance = (id: string, reply: string) =>
  endpoint(
    '/grievances/' + id + '/reply',
    () => {
      const row = grievances.find((r) => r.id === id)
      if (!row) throw new Error('Aduan tidak ditemukan.')
      row.reply = reply
      row.status = 'ditanggapi'
    },
    'POST',
    { reply },
  )
export const lookupGrievance = (id: string) =>
  useMock
    ? Promise.resolve(structuredClone(grievances.find((r) => r.id === id) ?? null))
    : anonymousPost<Grievance | null>('/grievances/lookup', { id })
