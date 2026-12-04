import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '../../components/DataTable'
import { Data, Field, Heading, Badge, Table } from '../../components/ui'
import { finishExit, getSeverance, saveRow, uploadTask, signDocument } from '../../api/phase2'
import { useSession } from '../../components/session'
import { date, rupiah, localToday } from '../../format'
import { Action, Form, Rows, People, Missing, value } from './shared'
import { Inbox } from './Approvals'
import { sendDocument } from '../../api/documents'

export function Assets() {
  const [active, setActive] = useState('')
  const [holder, setHolder] = useState('')
  return (
    <>
      <Heading title="Inventaris aset" />
      <Rows kind="assets">
        {(assets) => (
          <People>
            {(people) => {
              const asset = assets.find((a) => a.id === active)
              return (
                <>
                  <section className="panel section">
                    <DataTable
                      rows={assets}
                      name="aset.csv"
                      columns={[
                        { title: 'Kode', value: (a) => a.code },
                        { title: 'Aset', value: (a) => a.name },
                        {
                          title: 'Pemegang',
                          value: (a) =>
                            people.find((p) => p.id === a.holder_employee_id)?.full_name ?? 'Tersedia',
                        },
                        {
                          title: 'Nilai buku',
                          value: (a) => a.book_value,
                          numeric: true,
                          render: (a) => rupiah(a.book_value),
                        },
                        {
                          title: 'Tindakan',
                          value: () => '',
                          csv: false,
                          render: (a) => (
                            <button
                              onClick={() => {
                                setActive(a.id)
                                setHolder('')
                              }}
                            >
                              Kelola aset
                            </button>
                          ),
                        },
                      ]}
                    />
                  </section>
                  {asset && (
                    <>
                      <section className="panel section">
                        <h2>{asset.name}</h2>
                        <p>
                          {asset.serial_no} · {asset.condition}
                        </p>
                        <div className="print-label">
                          <QRCodeSVG value={asset.code} size={110} />
                          <strong>{asset.code}</strong>
                        </div>
                        <button onClick={() => window.print()}>Cetak label QR</button>
                        {asset.holder_employee_id ? (
                          <Action
                            label="Catat pengembalian"
                            perform={() =>
                              saveRow('assets', { ...asset, holder_employee_id: null }, asset.id)
                            }
                          />
                        ) : (
                          <>
                            <Field label="Pinjamkan kepada">
                              <select value={holder} onChange={(e) => setHolder(e.target.value)}>
                                <option value="">Pilih karyawan</option>
                                {people.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.full_name}
                                  </option>
                                ))}
                              </select>
                            </Field>
                            <Action
                              label="Catat peminjaman"
                              disabled={!holder}
                              perform={() =>
                                saveRow('assets', { ...asset, holder_employee_id: holder }, asset.id)
                              }
                            />
                          </>
                        )}
                        <h3>Riwayat perawatan</h3>
                        <Rows kind="maintenance">
                          {(rows) => (
                            <Table
                              headings={['Tanggal', 'Perawatan']}
                              rows={rows
                                .filter((r) => r.parent_id === asset.id)
                                .map((r) => ({ id: r.id, cells: [date(r.date), r.text] }))}
                            />
                          )}
                        </Rows>
                      </section>
                      <Form
                        title="Catat perawatan"
                        inputs={[
                          { key: 'date', label: 'Tanggal perawatan', type: 'date' },
                          { key: 'text', label: 'Pekerjaan', type: 'textarea' },
                        ]}
                        submit={(f) =>
                          saveRow('maintenance', {
                            parent_id: asset.id,
                            date: value(f, 'date'),
                            text: value(f, 'text'),
                          })
                        }
                      />
                    </>
                  )}
                </>
              )
            }}
          </People>
        )}
      </Rows>
    </>
  )
}

export function Onboarding({ personal = false }: { personal?: boolean }) {
  const me = useSession()
  const [person, setPerson] = useState('')
  return (
    <>
      <Heading title={personal ? 'Onboarding Anda' : 'Onboarding karyawan'} />
      {!personal && (
        <>
          <Form
            title="Template checklist"
            inputs={[
              { key: 'title', label: 'Nama tugas' },
              { key: 'body', label: 'Petunjuk', type: 'textarea' },
            ]}
            submit={(f) => saveRow('checklists', { title: value(f, 'title'), body: value(f, 'body') })}
          />
          <People>
            {(people) => (
              <Rows kind="checklists">
                {(templates) => (
                  <Form
                    title="Tetapkan tugas"
                    inputs={[
                      {
                        key: 'employee',
                        label: 'Karyawan baru',
                        choices: people.map((p) => ({ value: p.id, label: p.full_name })),
                      },
                      {
                        key: 'template',
                        label: 'Template',
                        choices: templates.map((t) => ({ value: t.id, label: t.title })),
                      },
                      {
                        key: 'owner',
                        label: 'Penanggung jawab',
                        choices: ['karyawan', 'atasan', 'admin_hr', 'it'],
                      },
                      { key: 'due', label: 'Tenggat', type: 'date' },
                    ]}
                    submit={(f) =>
                      saveRow('onboarding', {
                        employee_id: value(f, 'employee'),
                        title: templates.find((t) => t.id === value(f, 'template'))!.title,
                        owner: value(f, 'owner') as 'karyawan' | 'atasan' | 'admin_hr' | 'it',
                        due_date: value(f, 'due'),
                        done: false,
                      })
                    }
                  />
                )}
              </Rows>
            )}
          </People>
        </>
      )}
      <section className="panel section">
        <h2>Progres tugas</h2>
        {!personal && (
          <People>
            {(people) => (
              <Field label="Karyawan">
                <select value={person} onChange={(e) => setPerson(e.target.value)}>
                  <option value="">Semua karyawan</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </People>
        )}
        <Rows kind="onboarding" scope={personal ? 'me' : 'admin'} employee={me.employee_id ?? ''}>
          {(all) => {
            const rows = all.filter((r) => personal || !person || person === r.employee_id)
            return rows.length ? (
              <>
                <p>
                  {rows.filter((r) => r.done).length} dari {rows.length} tugas selesai
                </p>
                {rows.map((r) => (
                  <article className="panel section" key={r.id}>
                    <h3>{r.title}</h3>
                    <p>
                      {r.owner} · {date(r.due_date)}
                    </p>
                    <Badge value={r.done ? 'selesai' : 'menunggu'} />
                    {(!personal || r.owner === 'karyawan') && !r.done && (
                      <>
                        <Action
                          label="Tandai selesai"
                          perform={() => saveRow('onboarding', { ...r, done: true }, r.id)}
                        />
                        {personal && (
                          <Form
                            title="Unggah dokumen"
                            inputs={[
                              {
                                key: 'file',
                                label: 'Dokumen',
                                type: 'file',
                                accept: 'application/pdf,image/*',
                              },
                            ]}
                            label="Unggah"
                            submit={(f) => uploadTask(r.id, f.get('file') as File)}
                          />
                        )}
                      </>
                    )}
                  </article>
                ))}
              </>
            ) : (
              <Missing text="Belum ada tugas onboarding" />
            )
          }}
        </Rows>
      </section>
    </>
  )
}

function Severance({ employee }: { employee: string }) {
  const query = useQuery({
    queryKey: ['fase2', 'severance', employee],
    queryFn: () => getSeverance(employee),
  })
  return (
    <Data query={query}>
      {(r) => (
        <section className="panel section">
          <h2>Hasil pesangon</h2>
          <p>
            {r.reason_code} · Masa kerja {r.years_of_service} tahun
          </p>
          <Table
            headings={['Komponen', 'Jumlah', 'Penjelasan']}
            numeric={[1]}
            rows={r.lines.map((line, i) => ({
              id: String(i),
              cells: [line.name, rupiah(line.amount), line.explanation],
            }))}
          />
          <strong>Total {rupiah(r.total)}</strong>
          <p>Dasar hukum · {r.legal_basis}</p>
        </section>
      )}
    </Data>
  )
}
export function Offboarding({ personal = false }: { personal?: boolean }) {
  const me = useSession()
  const [selected, setSelected] = useState('')
  return (
    <>
      <Heading title={personal ? 'Offboarding Anda' : 'Offboarding'} />
      {!personal && <Inbox embedded only={['resign']} />}
      <Rows kind="resignations" scope={personal ? 'me' : 'admin'} employee={me.employee_id ?? ''}>
        {(rows) => {
          const r = rows.find((item) => item.id === selected) ?? rows[0]
          if (!r) return <Missing text="Belum ada pengunduran diri" />
          return (
            <>
              <section className="panel section">
                <h2>Pengunduran diri</h2>
                <Field label="Pengajuan">
                  <select value={r.id} onChange={(e) => setSelected(e.target.value)}>
                    {rows.map((item) => (
                      <option key={item.id} value={item.id}>
                        {date(item.last_day)} · {item.reason}
                      </option>
                    ))}
                  </select>
                </Field>
                <p>{r.reason}</p>
                <Badge value={r.status} />
              </section>
              <section className="panel section">
                <h2>Checklist offboarding</h2>
                <Rows kind="offboarding" scope={personal ? 'me' : 'admin'} employee={me.employee_id ?? ''}>
                  {(all) => (
                    <Table
                      headings={['Tugas', 'Status', 'Tindakan']}
                      rows={all
                        .filter((t) => t.employee_id === r.employee_id)
                        .map((t) => ({
                          id: t.id,
                          cells: [
                            t.title,
                            t.done ? 'Selesai' : 'Menunggu',
                            <Action
                              label="Tandai selesai"
                              disabled={
                                t.done || (personal && t.kind !== 'serah_terima' && t.kind !== 'dokumen')
                              }
                              perform={() => saveRow('offboarding', { ...t, done: true }, t.id)}
                            />,
                          ],
                        }))}
                    />
                  )}
                </Rows>
              </section>
              {!personal && (
                <>
                  <Form
                    title="Exit interview"
                    inputs={[{ key: 'text', label: 'Catatan wawancara', type: 'textarea' }]}
                    submit={(f) =>
                      saveRow('exits', { parent_id: r.id, text: value(f, 'text'), date: localToday() })
                    }
                  />
                  <Rows kind="exits">
                    {(all) => all.filter((t) => t.parent_id === r.id).map((t) => <p key={t.id}>{t.text}</p>)}
                  </Rows>
                  <Severance employee={r.employee_id} />
                  <People>
                    {(people) => (
                      <section className="panel section">
                        <h2>Pratinjau surat pengalaman kerja</h2>
                        <p>
                          Yayasan Sava Vana Nawa menerangkan bahwa{' '}
                          {people.find((p) => p.id === r.employee_id)?.full_name} telah bekerja di yayasan ini
                          hingga {date(r.last_day)}.
                        </p>
                      </section>
                    )}
                  </People>
                  <Rows kind="assets">
                    {(assets) => {
                      const held = assets.filter((a) => a.holder_employee_id === r.employee_id)
                      return (
                        <section className="panel section">
                          {held.length > 0 && (
                            <p className="contract-banner amber">
                              Aset belum kembali · {held.map((a) => a.name).join(', ')}
                            </p>
                          )}
                          <Action
                            label="Selesaikan offboarding"
                            disabled={!!held.length || r.status !== 'disetujui'}
                            perform={() => finishExit(r.id)}
                          />
                        </section>
                      )
                    }}
                  </Rows>
                </>
              )}
            </>
          )
        }}
      </Rows>
    </>
  )
}

export function Taxes() {
  const [period, setPeriod] = useState('')
  return (
    <>
      <Heading title="Ekspor Coretax" />
      <section className="panel section">
        <Field label="Periode">
          <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
        <Rows kind="taxes">
          {(all) => (
            <Table
              headings={['Periode', 'Jenis', 'Karyawan', 'Status', 'Berkas']}
              numeric={[2]}
              rows={all
                .filter((r) => !period || r.period === period)
                .map((r) => ({
                  id: r.id,
                  cells: [
                    r.period,
                    r.kind === 'a1_tahunan' ? 'A1 tahunan' : 'Bupot bulanan',
                    r.employee_count,
                    <Badge value={r.status} />,
                    r.file_url ? (
                      <a className="button" href={r.file_url} download>
                        Unduh file
                      </a>
                    ) : (
                      'Belum tersedia'
                    ),
                  ],
                }))}
            />
          )}
        </Rows>
      </section>
    </>
  )
}

export function Documents({ personal = false }: { personal?: boolean }) {
  const me = useSession()
  return (
    <>
      <Heading title={personal ? 'Tanda tangan Anda' : 'Dokumen dan tanda tangan'} />
      {!personal && (
        <>
          <Form
            title="Template surat"
            inputs={[
              { key: 'title', label: 'Judul' },
              { key: 'body', label: 'Isi surat', type: 'textarea' },
            ]}
            submit={(f) => saveRow('templates', { title: value(f, 'title'), body: value(f, 'body') })}
          />
          <People>
            {(people) => (
              <Rows kind="templates">
                {(templates) => (
                  <Form
                    title="Kirim dokumen"
                    inputs={[
                      {
                        key: 'template',
                        label: 'Template',
                        choices: templates.map((t) => ({ value: t.id, label: t.title })),
                      },
                      {
                        key: 'employee',
                        label: 'Penanda tangan',
                        choices: people.map((p) => ({ value: p.id, label: p.full_name })),
                      },
                    ]}
                    submit={(f) => sendDocument(value(f, 'template'), value(f, 'employee'))}
                  />
                )}
              </Rows>
            )}
          </People>
        </>
      )}
      <section className="panel section">
        <h2>Status dokumen</h2>
        <Rows kind="signatures" scope={personal ? 'me' : 'admin'} employee={me.employee_id ?? ''}>
          {(rows) =>
            rows.length ? (
              rows.map((r) => (
                <article className="panel section" key={r.id}>
                  <a className="arrow-link" href={r.document_url} target="_blank" rel="noreferrer">
                    Baca dokumen
                  </a>
                  <Badge value={r.status} />
                  {r.signers.map((s, i) => (
                    <p key={s.employee_id}>
                      Penanda tangan {i + 1} · {s.status}
                    </p>
                  ))}
                  {personal &&
                    r.signers.some((s) => s.employee_id === me.employee_id && s.status === 'menunggu') && (
                      <Form
                        title="Persetujuan dokumen"
                        inputs={[]}
                        label="Tandatangani"
                        submit={() => signDocument(r.id, me.employee_id!)}
                      >
                        <label className="check">
                          <input type="checkbox" required />
                          Saya sudah membaca dan menyetujui dokumen.
                        </label>
                      </Form>
                    )}
                </article>
              ))
            ) : (
              <Missing text="Belum ada permintaan tanda tangan" />
            )
          }
        </Rows>
      </section>
    </>
  )
}
