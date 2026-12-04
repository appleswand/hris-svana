import { translate } from '../../i18n'
import { createOffer, sendOffer } from '../../api/recruitment'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getUnits } from '../../api/employees'
import { getLocations } from '../../api/schedule'
import { applyJob, saveRow } from '../../api/phase2'
import { Data, Badge, Heading, Field, Table } from '../../components/ui'
import type { Application, JobPosting } from '../../types/draft'
import { Action, ApprovalTimeline, Form, Rows, Missing, People, value } from './shared'
import { rupiah } from '../../format'

const stages: Application['stage'][] = [
  'baru',
  'screening',
  'interview',
  'tes',
  'offer',
  'diterima',
  'ditolak',
]
export function Careers() {
  const { jobId } = useParams()
  const [sent, setSent] = useState('')
  return (
    <main className="career">
      <header className="section">
        <Link className="brand" to="/karier">
          <img src="/logo.png" alt="" /> {translate("SVANA")} </Link>
        <Heading title={translate("Lowongan kerja")} description={translate("Lowongan yang sedang dibuka. Kirim lamaran langsung dari halaman ini.")} />
      </header>
      <Rows kind="jobs" scope="public">
        {(jobs) => {
          const job = jobs.find((item) => item.id === jobId)
          if (!jobId)
            return jobs.length ? (
              jobs.map((item) => (
                <article className="panel section" key={item.id}>
                  <Badge value={item.employment_type} />
                  <h2>{item.title}</h2>
                  <p>{item.description}</p>
                  <Link className="arrow-link" to={'/karier/' + item.id}> {translate("Lihat lowongan")} </Link>
                </article>
              ))
            ) : (
              <Missing text="Belum ada lowongan terbuka" />
            )
          if (!job) return <Missing text="Lowongan tidak tersedia" />
          const whatsapp = (import.meta.env.VITE_RECRUITMENT_WA ?? '').replace(/\D/g, '')
          return (
            <>
              <article className="panel section">
                <Link to="/karier">{translate("Kembali ke lowongan")}</Link>
                <h2>{job.title}</h2>
                <p>{job.description}</p>
                <Badge value={job.employment_type} />
                <a
                  className="button"
                  href={
                    'https://wa.me/' +
                    whatsapp +
                    '?text=' +
                    encodeURIComponent(
                      'Saya ingin melamar sebagai ' + job.title + ' di ' + window.location.href,
                    )
                  }
                > {translate("Lamar via WhatsApp")} </a>
              </article>
              {sent === job.id ? (
                <p className="panel section" role="status"> {translate("Lamaran Anda sudah diterima.")} </p>
              ) : (
                <Form
                  title={translate("Lamar posisi ini")}
                  inputs={[
                    { key: 'full_name', label: 'Nama lengkap' },
                    { key: 'email', label: 'Email', type: 'email' },
                    { key: 'phone_wa', label: 'Nomor WhatsApp', type: 'tel' },
                    { key: 'cv', label: 'CV (PDF)', type: 'file', accept: 'application/pdf' },
                  ]}
                  label={translate("Kirim lamaran")}
                  submit={(form) => applyJob(job.id, form)}
                  after={() => setSent(job.id)}
                />
              )}
            </>
          )
        }}
      </Rows>
    </main>
  )
}

function JobEditor({ job, close }: { job?: JobPosting; close: () => void }) {
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits })
  const locations = useQuery({ queryKey: ['locations'], queryFn: getLocations })
  return (
    <Data query={units}>
      {(org) => (
        <Data query={locations}>
          {(sites) => (
            <Form
              title={translate("Editor lowongan")}
              inputs={[
                { key: 'title', label: 'Judul lowongan', value: job?.title },
                { key: 'description', label: 'Deskripsi', type: 'textarea', value: job?.description },
                {
                  key: 'org_unit_id',
                  label: 'Unit kerja',
                  choices: org.data.map((r) => ({ value: r.id, label: r.name })),
                  value: job?.org_unit_id,
                },
                {
                  key: 'location_id',
                  label: 'Lokasi',
                  choices: sites.data.map((r) => ({ value: r.id, label: r.name })),
                  value: job?.location_id,
                },
                {
                  key: 'employment_type',
                  label: 'Jenis kerja',
                  choices: ['PKWT', 'PKWTT', 'harian', 'magang', 'relawan'],
                  value: job?.employment_type,
                },
                {
                  key: 'channels',
                  label: 'Kanal publikasi (pisahkan dengan koma)',
                  value: job?.channels.join(', ') ?? 'Karier',
                },
                {
                  key: 'status',
                  label: 'Status',
                  choices: ['draf', 'terbit', 'tutup'],
                  value: job?.status ?? 'draf',
                },
              ]}
              submit={(f) =>
                saveRow(
                  'jobs',
                  {
                    title: value(f, 'title'),
                    description: value(f, 'description'),
                    org_unit_id: value(f, 'org_unit_id'),
                    location_id: value(f, 'location_id'),
                    employment_type: value(f, 'employment_type') as JobPosting['employment_type'],
                    channels: value(f, 'channels')
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                    status: value(f, 'status') as JobPosting['status'],
                    apply_url: job?.apply_url ?? '/karier',
                  },
                  job?.id,
                )
              }
              after={close}
            />
          )}
        </Data>
      )}
    </Data>
  )
}

function CandidateDetail({ application }: { application: Application }) {
  return (
    <Rows kind="candidates">
      {(rows) => {
        const c = rows.find((r) => r.id === application.candidate_id)
        if (!c) return <Missing text="Kandidat tidak ditemukan" />
        return (
          <>
            <section className="panel section">
              <Heading title={c.full_name} description={c.email} />
              <p>
                {c.phone_wa} · {c.source}
              </p>
              <iframe sandbox="" title={'CV ' + c.full_name} src={c.cv_url} className="doc-view" />
              <a href={c.cv_url} download> {translate("Unduh CV")} </a>
              <h3>{translate("Penilaian otomatis")}</h3><Badge value="berbasis_aturan"/>
              <p>{application.ai_score ?? 'Skor belum tersedia'}</p>
              {application.ai_reasons.map((reason) => (
                <p key={reason}>{reason}</p>
              ))}
              <Action
                label={application.hr_override ? 'Skor otomatis diabaikan' : 'Abaikan skor otomatis'}
                disabled={application.hr_override}
                perform={() => saveRow('applications', { ...application, hr_override: true }, application.id)}
              />
            </section>
            <Form
              title={translate("Catatan kandidat")}
              inputs={[{ key: 'text', label: 'Catatan HR', type: 'textarea' }]}
              submit={(f) =>
                saveRow('notes', {
                  parent_id: application.id,
                  text: value(f, 'text'),
                  date: new Date().toISOString().slice(0, 10),
                })
              }
            />
            <Rows kind="notes">
              {(notes) =>
                notes
                  .filter((n) => n.parent_id === application.id)
                  .map((n) => (
                    <p className="panel section" key={n.id}>
                      {n.text}
                    </p>
                  ))
              }
            </Rows>
            <People>
              {(people) => (
                <Form
                  title={translate("Jadwalkan interview")}
                  inputs={[
                    { key: 'scheduled_at', label: 'Tanggal dan jam (WIB)', type: 'datetime-local' },
                    {
                      key: 'interviewer',
                      label: 'Pewawancara',
                      choices: people.map((p) => ({ value: p.id, label: p.full_name })),
                    },
                    { key: 'mode', label: 'Metode', choices: ['online', 'tatap_muka'] },
                    { key: 'link', label: 'Tautan pertemuan', type: 'url', optional: true },
                  ]}
                  submit={(f) =>
                    saveRow('interviews', {
                      application_id: application.id,
                      scheduled_at: value(f, 'scheduled_at') + ':00+07:00',
                      interviewer_ids: [value(f, 'interviewer')],
                      mode: value(f, 'mode') as 'online' | 'tatap_muka',
                      link: value(f, 'link') || null,
                      feedback: null,
                    })
                  }
                />
              )}
            </People>
            <Rows kind="interviews">
              {(interviews) =>
                interviews
                  .filter((r) => r.application_id === application.id)
                  .map((r) => (
                    <p key={r.id} className="panel section"> {translate("Interview")} {r.mode} ·{' '}
                      {new Date(r.scheduled_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} {translate("WIB")} </p>
                  ))
              }
            </Rows>
            <Rows kind="templates">
              {(templates) => (
                <Form
                  title={translate("Buat surat penawaran")}
                  inputs={[
                    {
                      key: 'template',
                      label: 'Template surat',
                      choices: templates.map((t) => ({ value: t.id, label: t.title })),
                    },
                    { key: 'salary', label: 'Gaji yang ditawarkan (Rp)', type: 'number', min: 1 },
                    { key: 'start_date', label: 'Tanggal mulai', type: 'date' },
                  ]}
                  submit={(f) => {
                    const template = templates.find((t) => t.id === value(f, 'template'))!
                    return createOffer(
                      application.id,
                      c.full_name,
                      template.id,
                      template.body,
                      Number(value(f, 'salary')),
                      value(f, 'start_date'),
                    )
                  }}
                />
              )}
            </Rows>
            <Rows kind="offers">
              {(offers) =>
                offers
                  .filter((o) => o.application_id === application.id)
                  .map((o) => (
                    <article className="panel section" key={o.id}>
                      <h3>{translate("Surat penawaran")}</h3>
                      <p>
                        {rupiah(o.salary)} · {o.start_date}
                      </p>
                      <a href={o.document_url} target="_blank" rel="noreferrer"> {translate("Pratinjau surat")} </a>
                      <Badge value={o.sign_status} />
                      <Rows kind="tasks">
                        {(tasks) => {
                          const approvals = tasks.filter((t) => t.request_id === o.id)
                          return (
                            <>
                              <ApprovalTimeline tasks={approvals} />
                              <Link className="arrow-link" to="/admin/persetujuan"> {translate("Buka kotak masuk persetujuan")} </Link>
                              <Action
                                label={translate("Kirim untuk tanda tangan")}
                                disabled={
                                  o.sign_status !== 'belum' || approvals.some((t) => t.status !== 'disetujui')
                                }
                                perform={() => sendOffer(o.id)}
                              />
                            </>
                          )
                        }}
                      </Rows>
                    </article>
                  ))
              }
            </Rows>
          </>
        )
      }}
    </Rows>
  )
}

export function Recruitment() {
  const [editing, setEditing] = useState<JobPosting | 'new'>()
  const [jobId, setJob] = useState('')
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const client = useQueryClient()
  async function move(app: Application, stage: Application['stage']) {
    try {
      await saveRow('applications', { ...app, stage }, app.id)
      await client.invalidateQueries({ queryKey: ['fase2', 'applications'] })
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pemindahan gagal.')
    }
  }
  return (
    <>
      <Heading
        title={translate("Rekrutmen")}
        action={
          <button className="primary" onClick={() => setEditing('new')}> {translate("Buat lowongan")} </button>
        }
      />
      <Link className="arrow-link" to="/karier"> {translate("Buka halaman karier")} </Link>
      {editing && (
        <JobEditor
          key={editing === 'new' ? 'new' : editing.id}
          job={editing === 'new' ? undefined : editing}
          close={() => setEditing(undefined)}
        />
      )}
      <Rows kind="jobs">
        {(jobs) => {
          const active = jobs.find((r) => r.id === jobId) ?? jobs[0]
          return (
            <>
              <section className="panel section">
                <Table
                  headings={[translate("Lowongan"), translate("Status"), translate("Tindakan")]}
                  rows={jobs.map((r) => ({
                    id: r.id,
                    cells: [
                      r.title,
                      <Badge value={r.status} />,
                      <div className="actions">
                        <button onClick={() => setEditing(r)}>{translate("Ubah")}</button>
                        <button
                          onClick={() => {
                            setJob(r.id)
                            setSelected('')
                          }}
                        > {translate("Lihat pipeline")} </button>
                      </div>,
                    ],
                  }))}
                />
              </section>
              {active && (
                <Rows kind="applications">
                  {(all) => (
                    <Rows kind="candidates">
                      {(candidates) => {
                        const apps = all.filter((a) => a.job_id === active.id)
                        const detail = apps.find((a) => a.id === selected)
                        return (
                          <>
                            <section className="panel section">
                              <h2>{translate("Pipeline ·")} {active.title}</h2>
                              {error && <p role="alert">{error}</p>}
                              <div className="kanban">
                                {stages.map((stage) => (
                                  <section
                                    key={stage}
                                    onDragOver={(e) => e.preventDefault()}
                                    onDrop={(e) => {
                                      const app = apps.find(
                                        (a) => a.id === e.dataTransfer.getData('application'),
                                      )
                                      if (app) void move(app, stage)
                                    }}
                                  >
                                    <h3>{stage}</h3>
                                    {apps
                                      .filter((a) => a.stage === stage)
                                      .map((a) => (
                                        <article
                                          className="panel section"
                                          draggable
                                          key={a.id}
                                          onDragStart={(e) => e.dataTransfer.setData('application', a.id)}
                                        >
                                          <button onClick={() => setSelected(a.id)}>
                                            {candidates.find((c) => c.id === a.candidate_id)?.full_name ??
                                              'Kandidat'}
                                          </button>
                                          <Field label={translate("Pindah tahap")}>
                                            <select
                                              value={a.stage}
                                              onChange={(e) =>
                                                void move(a, e.target.value as Application['stage'])
                                              }
                                            >
                                              {stages.map((s) => (
                                                <option key={s}>{s}</option>
                                              ))}
                                            </select>
                                          </Field>
                                        </article>
                                      ))}
                                  </section>
                                ))}
                              </div>
                            </section>
                            {detail && <CandidateDetail key={detail.id} application={detail} />}
                          </>
                        )
                      }}
                    </Rows>
                  )}
                </Rows>
              )}
            </>
          )
        }}
      </Rows>
    </>
  )
}
