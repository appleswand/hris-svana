import { translate } from '../../i18n'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, ReferenceLine } from 'recharts'
import {
  getEngagement,
  announce,
  createSurvey,
  respondSurvey,
  getSurveyResult,
  giveKudos,
  submitGrievance,
  getGrievances,
  replyGrievance,
  lookupGrievance,
} from '../../api/engagement'
import { Data, Heading, Badge, Table } from '../../components/ui'
import { Form, People, Missing, value } from '../phase2/shared'
import { useSession } from '../../components/session'
import { date } from '../../format'
function Results({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['pulse-result', id], queryFn: () => getSurveyResult(id) })
  return (
    <Data query={q}>
      {(r) =>
        r ? (
          <section className="stack">
            <h3>{translate("Hasil survei")}</h3>
            <p> {translate("Respons")} {r.response_rate}{translate("% · eNPS")} {r.enps ?? 'Belum tersedia'}
            </p>
            <div className="chart">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart
                  data={[
                    { label: 'Respons (%)', nilai: r.response_rate },
                    { label: 'eNPS', nilai: r.enps },
                  ]}
                >
                  <XAxis dataKey="label" />
                  <YAxis domain={[-100, 100]} />
                  <ReferenceLine y={0} stroke="var(--muted)" />
                  <Bar dataKey="nilai" fill="var(--brand)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Table
              headings={[translate("Pertanyaan"), translate("Rata-rata")]}
              numeric={[1]}
              rows={r.by_question.map((item, i) => ({
                id: String(i),
                cells: [item.question, item.average ?? '—'],
              }))}
            />
          </section>
        ) : (
          <Missing text="Hasil belum tersedia" />
        )
      }
    </Data>
  )
}
function Grievances({ admin }: { admin: boolean }) {
  const [code, setCode] = useState('')
  const [lookup, setLookup] = useState('')
  const list = useQuery({ queryKey: ['grievances-admin'], queryFn: getGrievances, enabled: admin })
  const result = useQuery({
    queryKey: ['grievance-status', lookup],
    queryFn: () => lookupGrievance(lookup),
    enabled: !!lookup,
  })
  return (
    <>
      <p> {translate("Identitas pelapor tidak disimpan dalam data aduan. Hindari mencantumkan nama atau nomor kontak. Simpan kode untuk melihat tanggapan.")} </p>
      <Form
        title={translate("Kirim aduan anonim")}
        inputs={[
          { key: 'category', label: 'Kategori', choices: ['Lingkungan kerja', 'Fasilitas', 'Lainnya'] },
          { key: 'message', label: 'Isi aduan', type: 'textarea' },
        ]}
        submit={async (f) => {
          const r = await submitGrievance(value(f, 'category'), value(f, 'message'))
          setCode(r.id)
        }}
      />
      {code && (
        <p role="status"> {translate("Kode aduan Anda")} <strong>{code}</strong>
        </p>
      )}
      <Form
        title={translate("Periksa tanggapan")}
        inputs={[{ key: 'code', label: 'Kode aduan' }]}
        label={translate("Periksa")}
        submit={async (f) => setLookup(value(f, 'code'))}
      />
      {lookup && (
        <Data query={result}>
          {(r) =>
            r ? (
              <p>
                {r.status} · {r.reply ?? 'Belum ada tanggapan'}
              </p>
            ) : (
              <Missing text="Aduan tidak ditemukan" />
            )
          }
        </Data>
      )}
      {admin && (
        <Data query={{ ...list, data: list.data && { rows: list.data } }}>
          {({ rows }) =>
            rows.length ? (
              rows.map((g) => (
                <article className="panel section" key={g.id}>
                  <Badge value={g.status} />
                  <h3>{g.category}</h3>
                  <p>{g.message}</p>
                  {g.reply && <p>{g.reply}</p>}
                  <Form
                    title={translate("Tanggapan HR")}
                    inputs={[{ key: 'reply', label: 'Tanggapan', type: 'textarea' }]}
                    submit={(f) => replyGrievance(g.id, value(f, 'reply'))}
                  />
                </article>
              ))
            ) : (
              <Missing text="Belum ada aduan" />
            )
          }
        </Data>
      )}
    </>
  )
}
export function Engagement({ admin = false }: { admin?: boolean }) {
  const me = useSession(),
    canManage = admin && me.role === 'admin_hr'
  const [tab, setTab] = useState('Pengumuman')
  const q = useQuery({ queryKey: ['engagement', me.user_id], queryFn: getEngagement })
  return (
    <>
      <Heading title={translate("Ruang bersama")} />
      <nav className="actions">
        {['Pengumuman', 'Survei pulse', 'Apresiasi', 'Aduan anonim'].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      {tab === 'Aduan anonim' ? (
        <Grievances admin={canManage} />
      ) : (
        <Data query={q}>
          {(data) => (
            <>
              {tab === 'Pengumuman' && (
                <>
                  {canManage && (
                    <Form
                      title={translate("Terbitkan pengumuman")}
                      inputs={[
                        { key: 'title', label: 'Judul' },
                        { key: 'body', label: 'Isi pengumuman', type: 'textarea' },
                      ]}
                      submit={(f) => announce(value(f, 'title'), value(f, 'body'))}
                    />
                  )}
                  {data.announcements.length ? (
                    data.announcements.map((a) => (
                      <article key={a.id} className="panel section">
                        <small>{date(a.created_at)}</small>
                        <h2>{a.title}</h2>
                        <p>{a.body}</p>
                      </article>
                    ))
                  ) : (
                    <Missing text="Belum ada pengumuman" />
                  )}
                </>
              )}
              {tab === 'Survei pulse' && (
                <>
                  {canManage && (
                    <Form
                      title={translate("Buat survei pulse")}
                      inputs={[
                        { key: 'title', label: 'Judul survei' },
                        { key: 'questions', label: 'Pertanyaan (satu per baris)', type: 'textarea' },
                        { key: 'anonymous', label: 'Mode respons', choices: ['Anonim', 'Dengan identitas'] },
                      ]}
                      submit={(f) =>
                        createSurvey(
                          value(f, 'title'),
                          value(f, 'questions')
                            .split('\n')
                            .map((x) => x.trim())
                            .filter(Boolean),
                          value(f, 'anonymous') === 'Anonim',
                        )
                      }
                    />
                  )}
                  {data.surveys.length ? (
                    data.surveys.map((s) => (
                      <article className="panel section" key={s.id}>
                        <Badge value={s.anonymous ? 'Anonim' : 'Dengan identitas'} />
                        <Form
                          title={s.title}
                          inputs={s.questions.map((label, i) => ({
                            key: String(i),
                            label,
                            choices: Array.from({ length: 11 }, (_, n) => String(n)),
                          }))}
                          label={translate("Kirim respons")}
                          submit={(f) =>
                            respondSurvey(
                              s.id,
                              s.questions.map((_, i) => Number(value(f, String(i)))),
                              s.anonymous,
                            )
                          }
                        />
                        {canManage && <Results id={s.id} />}
                      </article>
                    ))
                  ) : (
                    <Missing text="Belum ada survei" />
                  )}
                </>
              )}
              {tab === 'Apresiasi' && (
                <People>
                  {(people) => (
                    <>
                      <Form
                        title={translate("Berikan apresiasi")}
                        inputs={[
                          {
                            key: 'to',
                            label: 'Penerima',
                            choices: people
                              .filter((p) => p.id !== me.employee_id)
                              .map((p) => ({ value: p.id, label: p.full_name })),
                          },
                          {
                            key: 'tag',
                            label: 'Nilai B.E.R.K.A.H.',
                            choices: ['B', 'E', 'R', 'K', 'A', 'H'],
                          },
                          { key: 'message', label: 'Pesan apresiasi', type: 'textarea' },
                        ]}
                        submit={(f) =>
                          giveKudos(me.employee_id!, value(f, 'to'), value(f, 'message'), value(f, 'tag'))
                        }
                      />
                      {data.kudos.length ? (
                        data.kudos.map((k) => (
                          <article className="panel section" key={k.id}>
                            <Badge value={'B.E.R.K.A.H. · ' + k.value_tag} />
                            <strong>
                              {people.find((p) => p.id === k.from_id)?.full_name} {translate("untuk")}{' '}
                              {people.find((p) => p.id === k.to_id)?.full_name}
                            </strong>
                            <p>{k.message}</p>
                          </article>
                        ))
                      ) : (
                        <Missing text="Belum ada apresiasi" />
                      )}
                    </>
                  )}
                </People>
              )}
            </>
          )}
        </Data>
      )}
    </>
  )
}
