import { translate } from '../../i18n'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getLearning, getMaterial, enroll, completeCourse } from '../../api/learning'
import { useSession } from '../../components/session'
import { Data, Heading, Field, Badge } from '../../components/ui'
import { Action, Missing } from '../phase2/shared'
import type { Course, Enrollment } from '../../types/draft/phase3'
function Player({ course, entry }: { course: Course; entry: Enrollment }) {
  const q = useQuery({ queryKey: ['course-material', course.id], queryFn: () => getMaterial(course.id) })
  const [answer, setAnswer] = useState('')
  return (
    <section className="panel section">
      <h2>{course.title}</h2>
      <Data query={q}>
        {(m) => (
          <>
            {course.kind === 'video' && m.url && (
              <video controls playsInline src={m.url} aria-label={course.title} />
            )}
            {(course.kind === 'scorm' || course.kind === 'dokumen') && m.url && (
              <iframe
                className="doc-view"
                title={course.title}
                sandbox={course.kind === 'scorm' ? 'allow-scripts' : ''}
                src={m.url}
              />
            )}
            {course.kind === 'kuis' && (
              <Field label={m.question ?? 'Jawaban kuis'}>
                <select value={answer} onChange={(e) => setAnswer(e.target.value)}>
                  <option value="">{translate("Pilih jawaban")}</option>
                  {m.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </Field>
            )}
            <p>{translate("Progres")} {entry.progress}%</p>
            <progress aria-label={translate("Progres belajar")} max={100} value={entry.progress} />
            {entry.status !== 'selesai' && (
              <Action
                label={course.kind === 'kuis' ? 'Kirim jawaban' : 'Tandai materi selesai'}
                disabled={course.kind === 'kuis' && !answer}
                perform={() => completeCourse(entry.id, answer || undefined)}
              />
            )}
            {entry.certificate_url && (
              <a className="button" href={entry.certificate_url} download> {translate("Unduh sertifikat")} </a>
            )}
          </>
        )}
      </Data>
    </section>
  )
}
export function Learning() {
  const me = useSession(),
    employee = me.employee_id ?? ''
  const [selected, setSelected] = useState('')
  const q = useQuery({
    queryKey: ['learning', employee],
    queryFn: () => getLearning(employee),
    enabled: !!employee,
  })
  return (
    <>
      <Heading title={translate("Belajar")} description={translate("Materi, rekomendasi, dan sertifikat Anda.")} />
      {!employee ? (
        <Missing text="Profil karyawan belum terhubung" />
      ) : (
        <Data query={q}>
          {(data) => {
            const course = data.courses.find((c) => c.id === selected)
            const entry = data.enrollments.find((r) => r.course_id === selected)
            return (
              <>
                {course && entry && <Player key={course.id} course={course} entry={entry} />}
                <div className="course-list">
                  {data.courses.length ? (
                    data.courses.map((c) => {
                      const e = data.enrollments.find((r) => r.course_id === c.id)
                      const reason =
                        e?.recommended_reason ??
                        data.recommendations.find((r) => r.course_id === c.id)?.reason
                      return (
                        <article className="panel section" key={c.id}>
                          <Badge value={c.kind} />
                          <h2>{c.title}</h2>
                          <p>{c.duration_min} {translate("menit")}</p>
                          {reason && (
                            <p>
                              <strong>{translate("Rekomendasi · Saran AI")}</strong>
                              <br />
                              {reason}
                            </p>
                          )}
                          {e ? (
                            <button onClick={() => setSelected(c.id)}>{translate("Buka materi")}</button>
                          ) : (
                            <Action
                              label={translate("Mulai belajar")}
                              perform={async () => {
                                await enroll(c.id, employee)
                                setSelected(c.id)
                              }}
                            />
                          )}
                        </article>
                      )
                    })
                  ) : (
                    <Missing text="Katalog kursus masih kosong" />
                  )}
                </div>
              </>
            )
          }}
        </Data>
      )}
    </>
  )
}
