import { translate } from '../../i18n'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  getPerformance,
  saveCycle,
  checkInKr,
  submitReview,
  saveMeeting,
  saveCalibration,
  createObjective,
  type ObjectiveInput,
} from '../../api/performance'
import { getEmployees, getUnits } from '../../api/employees'
import { getCompliance } from '../../api/compliance'
import { stages, krSources, type KrSource, type Objective, type Review, type CalibrationEntry } from '../../types/draft/phase3'
import { Heading, Data, Badge, Field, Table, StatCard, Failure } from '../../components/ui'
import { Form, Action, People, Missing, value } from '../phase2/shared'
import { useSession } from '../../components/session'
import { date, localToday } from '../../format'
const severity = ['kritis', 'peringatan', 'info'] as const
export function Radar() {
  const q = useQuery({ queryKey: ['compliance'], queryFn: getCompliance })
  return (
    <>
      <Heading title={translate("Radar kepatuhan")} description={translate("Temuan dan tindak lanjut organisasi Anda.")} />
      <Data query={q}>
        {(data) =>
          data.length ? (
            <>
              <div className="stats-grid">
                {severity.map((s, i) => (
                  <StatCard
                    key={s}
                    label={s}
                    icon={<Badge value={s} />}
                    tone={['red', 'amber', 'blue'][i]}
                    caption={translate("Temuan")}
                    value={data.filter((r) => r.severity === s).length}
                  />
                ))}
              </div>
              {[...new Set(data.map((r) => r.category))].map((c) => (
                <section className="panel section" key={c}>
                  <h2>{c.replace('_', ' ')}</h2>
                  {data
                    .filter((r) => r.category === c)
                    .map((r) => (
                      <article className="stack" key={r.id}>
                        <h3>{r.title}</h3>
                        <Badge value={r.severity} />
                        <p>{r.detail}</p>
                        <p>
                          {r.affected_count} {translate("terdampak · Tenggat")} {date(r.due_date)}
                        </p>
                        <Link className="arrow-link" to={r.link}> {translate("Buka perbaikan")} </Link>
                      </article>
                    ))}
                </section>
              ))}
            </>
          ) : (
            <Missing text="Belum ada temuan" />
          )
        }
      </Data>
    </>
  )
}
function Tree({
  rows,
  parent = null,
  ancestors = [],
}: {
  rows: Objective[]
  parent?: string | null
  ancestors?: string[]
}) {
  return (
    <ul className="org-tree">
      {rows
        .filter((o) => o.parent_id === parent && !ancestors.includes(o.id))
        .map((o) => (
          <li key={o.id}>
            <article className="section">
              <h3>{o.title}</h3>
              <p>
                {o.owner_kind} · {o.progress}%
              </p>
              <progress max={100} value={o.progress} aria-label={'Progres ' + o.title} />
              {o.key_results.map((k) => (
                <details key={k.id}>
                  <summary>
                    {k.title} · {k.current} / {k.target} {k.unit} · {krSources[k.source ?? 'manual']}{(k.weight ?? 1) !== 1 ? ` · bobot ${k.weight}` : ''}
                  </summary>
                  {(k.source ?? 'manual') === 'manual' ? <Form
                    title={translate("Check-in key result")}
                    inputs={[{ key: 'current', label: 'Capaian terbaru', type: 'number', value: k.current }]}
                    submit={(f) => checkInKr(o.id, k.id, Number(value(f, 'current')))}
                  /> : <p>{translate("Angka ini dihitung otomatis oleh mesin.")}</p>}
                </details>
              ))}
            </article>
            <Tree rows={rows} parent={o.id} ancestors={[...ancestors, o.id]} />
          </li>
        ))}
    </ul>
  )
}
export function Performance() {
  const me = useSession()
  const [id, setId] = useState('')
  const q = useQuery({
    queryKey: ['performance', me.user_id, id],
    queryFn: () => getPerformance(id || undefined),
  })
  const [person, setPerson] = useState('')
  const [tab, setTab] = useState('Siklus')
  const [moving, setMoving] = useState('')
  const [error, setError] = useState('')
  const tabs = ['Siklus', 'OKR', 'Penilaian 360', 'Kalibrasi']
  return (
    <>
      <Heading title={translate("Kinerja")} />
      <nav className="actions">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      <Data query={q}>
        {(data) => (
          <People>
            {(people) => {
              const cycle = data.cycles.find((c) => c.id === id) ?? data.cycles[0]
              const employee = person || people[0]?.id || ''
              const evidence = data.evidence.find(
                (e) => e.employee_id === employee && e.cycle_id === cycle?.id,
              )
              const choices = people.map((p) => ({ value: p.id, label: p.full_name }))
              const board = data.calibration
              async function move(employee_id: string, performance: number, potential: number) {
                const row = board.find((r) => r.employee_id === employee_id)
                if (!row || !cycle) return
                try {
                  await saveCalibration(cycle.id, {
                    ...row,
                    performance: performance as CalibrationEntry['performance'],
                    potential: potential as CalibrationEntry['potential'],
                  })
                  await q.refetch()
                  setMoving('')
                  setError('')
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Pemindahan gagal.')
                }
              }
              return (
                <>
                  {cycle && (
                    <Field label={translate("Siklus penilaian")}>
                      <select value={cycle.id} onChange={(e) => setId(e.target.value)}>
                        {data.cycles.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  {tab === 'Siklus' && (
                    <>
                      {cycle && (
                        <section className="panel section">
                          <h2>{cycle.name}</h2>
                          <p>
                            {date(cycle.start_date)} – {date(cycle.end_date)}
                          </p>
                          <ol className="cycle-steps">
                            {stages.map((s) => (
                              <li key={s} aria-current={s === cycle.stage ? 'step' : undefined}>
                                {s}
                              </li>
                            ))}
                          </ol>
                          {stages.indexOf(cycle.stage) < 4 && (
                            <Action
                              label={translate("Lanjutkan tahap siklus")}
                              perform={() =>
                                saveCycle(
                                  { ...cycle, stage: stages[stages.indexOf(cycle.stage) + 1] },
                                  cycle.id,
                                )
                              }
                            />
                          )}
                        </section>
                      )}
                      <Form
                        title={translate("Buat siklus")}
                        inputs={[
                          { key: 'name', label: 'Nama siklus' },
                          { key: 'start', label: 'Tanggal mulai', type: 'date' },
                          { key: 'end', label: 'Tanggal akhir', type: 'date' },
                        ]}
                        submit={(f) =>
                          saveCycle({
                            name: value(f, 'name'),
                            stage: 'perencanaan',
                            start_date: value(f, 'start'),
                            end_date: value(f, 'end'),
                          })
                        }
                      />
                    </>
                  )}
                  {tab === 'OKR' && (
                    <section className="panel section" id="okr">
                      <ObjectiveForm objectives={data.objectives} />
                      <h2>{translate("Pohon OKR")}</h2>
                      {data.objectives.length ? (
                        <Tree rows={data.objectives} />
                      ) : (
                        <Missing text="Belum ada tujuan" />
                      )}
                    </section>
                  )}
                  {tab === 'Penilaian 360' && cycle && (
                    <>
                      <Field label={translate("Karyawan yang dinilai")}>
                        <select value={employee} onChange={(e) => setPerson(e.target.value)}>
                          {choices.map((p) => (
                            <option key={p.value} value={p.value}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Form
                        key={cycle.id + employee}
                        title={translate("Penilaian 360")}
                        inputs={[
                          {
                            key: 'kind',
                            label: 'Hubungan penilai',
                            choices: ['diri', 'atasan', 'rekan', 'bawahan'],
                          },
                          {
                            key: 'score',
                            label: 'Skor kolaborasi (1–5)',
                            choices: ['1', '2', '3', '4', '5'],
                          },
                          { key: 'comment', label: 'Komentar kolaborasi', type: 'textarea' },
                        ]}
                        submit={(f) =>
                          submitReview({
                            cycle_id: cycle.id,
                            employee_id: employee,
                            reviewer_id: me.employee_id!,
                            kind: value(f, 'kind') as Review['kind'],
                            answers: [
                              {
                                question: 'Bagaimana kolaborasi karyawan dalam tim?',
                                score: Number(value(f, 'score')),
                                comment: value(f, 'comment'),
                              },
                            ],
                          })
                        }
                      />
                      <section className="panel section">
                        <h2>{translate("Ringkasan bukti")}</h2>
                        <Badge value="ringkasan_otomatis" />
                        {evidence ? (
                          <>
                            {evidence.highlights.map((h) => (
                              <p key={h}>{h}</p>
                            ))}
                            {evidence.sources.map((s) => (
                              <a
                                className="arrow-link"
                                key={s.link}
                                href={s.link}
                                onClick={() => {
                                  if (s.link === '#okr') setTab('OKR')
                                }}
                              >
                                {s.label}
                              </a>
                            ))}
                          </>
                        ) : (
                          <Missing text="Belum ada bukti pada siklus ini" />
                        )}
                      </section>
                      <Form
                        title={translate("Catatan 1-on-1")}
                        inputs={[{ key: 'note', label: 'Catatan pertemuan', type: 'textarea' }]}
                        submit={(f) =>
                          saveMeeting({
                            employee_id: employee,
                            cycle_id: cycle.id,
                            date: localToday(),
                            note: value(f, 'note'),
                          })
                        }
                      />
                      <section className="panel section">
                        <h2>{translate("Riwayat evaluasi")}</h2>
                        <Table
                          headings={[translate("Penilai"), translate("Skor"), translate("Komentar")]}
                          numeric={[1]}
                          rows={data.reviews
                            .filter((r) => r.employee_id === employee && r.cycle_id === cycle.id)
                            .flatMap((r) =>
                              r.answers.map((a, i) => ({
                                id: r.id + i,
                                cells: [r.kind, a.score ?? '—', a.comment],
                              })),
                            )}
                        />
                        {data.notes
                          .filter((n) => n.employee_id === employee && n.cycle_id === cycle.id)
                          .map((n) => (
                            <p key={n.id}>
                              {date(n.date)} · {n.note}
                            </p>
                          ))}
                      </section>
                    </>
                  )}
                  {tab === 'Kalibrasi' && cycle && (
                    <section className="panel section">
                      <h2>{translate("Kalibrasi 9-box")}</h2>
                      <p>{translate("Pilih atau seret kartu karyawan, lalu pilih kotak tujuan.")}</p>
                      {error && <p role="alert">{error}</p>}
                      {!board.length && <Missing text="Belum ada entri kalibrasi" />}
                      <div className="nine-box">
                        {[3, 2, 1].flatMap((pot) =>
                          [1, 2, 3].map((per) => (
                            <section
                              key={pot + '-' + per}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault()
                                void move(e.dataTransfer.getData('employee'), per, pot)
                              }}
                            >
                              <h3> {translate("Kinerja")} {per} {translate("· Potensi")} {pot}
                              </h3>
                              {board
                                .filter((r) => r.potential === pot && r.performance === per)
                                .map((r) => (
                                  <button
                                    draggable
                                    onDragStart={(e) => e.dataTransfer.setData('employee', r.employee_id)}
                                    aria-pressed={moving === r.employee_id}
                                    key={r.employee_id}
                                    onClick={() => setMoving(r.employee_id)}
                                  >
                                    {people.find((p) => p.id === r.employee_id)?.full_name}
                                  </button>
                                ))}
                              {moving && (
                                <button onClick={() => void move(moving, per, pot)}>{translate("Tempatkan di sini")}</button>
                              )}
                            </section>
                          )),
                        )}
                      </div>
                    </section>
                  )}
                </>
              )
            }}
          </People>
        )}
      </Data>
    </>
  )
}

type KrDraft = { title: string; target: string; unit: string; source: KrSource; weight: string }
const emptyKr = (): KrDraft => ({ title: '', target: '', unit: '', source: 'manual', weight: '1' })

/** Buat tujuan dan target KPI. Sumber "laporan" diisi dari laporan harian yang divalidasi; "kehadiran"/"tepat_waktu" dari absensi. */
function ObjectiveForm({ objectives }: { objectives: Objective[] }) {
  const me = useSession()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Objective['owner_kind']>('karyawan')
  const [krs, setKrs] = useState<KrDraft[]>([emptyKr()])
  const units = useQuery({ queryKey: ['units'], queryFn: getUnits, enabled: open })
  const people = useQuery({ queryKey: ['employees', 'okr'], queryFn: () => getEmployees({ status: 'aktif', per_page: 100 }), enabled: open })
  const save = useMutation({
    mutationFn: (input: ObjectiveInput) => createObjective(input),
    onSuccess: () => { setOpen(false); setKrs([emptyKr()]); void client.invalidateQueries({ queryKey: ['performance'] }) },
  })
  if (me.role !== 'admin_hr') return null
  if (!open) return <div className="actions"><button className="primary" onClick={() => setOpen(true)}>{translate("Buat tujuan dan KPI")}</button></div>
  const patch = (i: number, change: Partial<KrDraft>) => setKrs(krs.map((k, j) => j === i ? { ...k, ...change } : k))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    save.mutate({
      owner_kind: kind, owner_id: kind === 'perusahaan' ? undefined : String(data.get('owner_id')), title: String(data.get('title')),
      parent_id: String(data.get('parent_id') ?? '') || undefined,
      key_results: krs.filter((k) => k.title.trim()).map((k) => ({ title: k.title.trim(), target: Number(k.target), unit: k.unit, source: k.source, weight: Number(k.weight) || 1 })),
    })
  }
  return <form className="form-grid panel section" onSubmit={submit}>
    <h3 className="wide">{translate("Tujuan baru")}</h3>
    <Field label="Judul tujuan" field="title" error={save.error}><input name="title" required maxLength={200} placeholder={translate("Contoh: Layanan penerima manfaat tepat waktu")} /></Field>
    <Field label="Pemilik tujuan"><select value={kind} onChange={(e) => setKind(e.target.value as Objective['owner_kind'])}>
      <option value="karyawan">{translate("Karyawan")}</option><option value="unit">{translate("Unit kerja")}</option><option value="perusahaan">{translate("Organisasi")}</option></select></Field>
    {kind !== 'perusahaan' && <Field label={kind === 'unit' ? 'Unit kerja' : 'Karyawan'} field="owner_id" error={save.error}><select name="owner_id" required>
      {(kind === 'unit' ? units.data?.data.map((u) => ({ id: u.id, name: u.name })) : people.data?.data.map((p) => ({ id: p.id, name: p.full_name })))?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select></Field>}
    <Field label="Turunan dari (opsional)"><select name="parent_id" defaultValue=""><option value="">{translate("— Tidak ada —")}</option>{objectives.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></Field>
    {krs.map((k, i) => <fieldset key={i} className="form-grid wide"><legend>{translate("Target")} {i + 1}</legend>
      <Field label="Nama target"><input value={k.title} onChange={(e) => patch(i, { title: e.target.value })} required={i === 0} placeholder={translate("Contoh: Kunjungan penerima manfaat")} /></Field>
      <Field label="Target angka"><input type="number" min="0.01" step="any" value={k.target} onChange={(e) => patch(i, { target: e.target.value })} required={!!k.title} /></Field>
      <Field label="Satuan"><input value={k.unit} onChange={(e) => patch(i, { unit: e.target.value })} maxLength={30} placeholder={k.source === 'kehadiran' || k.source === 'tepat_waktu' ? '%' : 'kunjungan'} /></Field>
      <Field label="Sumber angka"><select value={k.source} onChange={(e) => patch(i, { source: e.target.value as KrSource, ...(e.target.value === 'kehadiran' || e.target.value === 'tepat_waktu' ? { unit: '%', target: k.target || '95' } : {}) })}>
        {Object.entries(krSources).map(([value, label]) => <option key={value} value={value}>{translate(label)}</option>)}</select></Field>
      <Field label="Bobot (1–100)"><input type="number" min="1" max="100" value={k.weight} onChange={(e) => patch(i, { weight: e.target.value })} /></Field>
    </fieldset>)}
    {save.error && <Failure error={save.error} />}
    <div className="actions">
      {krs.length < 10 && <button type="button" onClick={() => setKrs([...krs, emptyKr()])}>{translate("Tambah target")}</button>}
      <button className="primary" disabled={save.isPending}>{translate(save.isPending ? 'Menyimpan…' : 'Simpan tujuan')}</button>
      <button type="button" onClick={() => setOpen(false)}>{translate("Batal")}</button>
    </div>
  </form>
}
