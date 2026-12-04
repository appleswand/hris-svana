import { translate } from '../../i18n'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { addDays, format, parseISO, startOfISOWeek } from 'date-fns'
import { readOcr, submitRequest } from '../../api/phase2'
import { getWeeklyOvertime } from '../../api/overtime'
import { Data, Badge, Failure, Field, Heading, Table } from '../../components/ui'
import { useSession } from '../../components/session'
import { date, localToday, rupiah } from '../../format'
import { ApprovalTimeline, Form, Missing, People, Rows } from './shared'
import { Inbox } from './Approvals'

function Receipt({ employee }: { employee: string }) {
  const [file, setFile] = useState<File>()
  const ocr = useMutation({ mutationFn: readOcr })
  return (
    <section className="panel section">
      <h2>{translate("Ajukan reimbursement")}</h2>
      <Field label={translate("Foto struk")}>
        <input
          type="file"
          accept="image/*"
          disabled={ocr.isPending}
          onChange={(e) => {
            const next = e.target.files?.[0]
            setFile(next)
            ocr.reset()
            if (next) ocr.mutate(next)
          }}
        />
      </Field>
      {ocr.isPending && <p role="status">{translate("Membaca struk…")}</p>}
      {ocr.error && <Failure error={ocr.error} retry={file ? () => ocr.mutate(file) : undefined} />}
      {file && ocr.data && (
        <Form
          key={file.name + file.lastModified}
          title={translate("Konfirmasi hasil OCR")}
          inputs={[
            { key: 'category', label: 'Kategori', choices: ['Transportasi', 'Konsumsi', 'Operasional'] },
            { key: 'merchant', label: 'Nama toko', value: ocr.data.merchant },
            { key: 'date', label: 'Tanggal struk', type: 'date', value: ocr.data.date },
            { key: 'amount', label: 'Nominal (Rp)', type: 'number', min: 1, value: ocr.data.amount },
          ]}
          label={translate("Konfirmasi dan ajukan")}
          submit={(f) => {
            f.set('receipt', file)
            return submitRequest('reimbursement', f, employee)
          }}
          after={() => {
            setFile(undefined)
            ocr.reset()
          }}
        />
      )}
    </section>
  )
}

export function EmployeeRequests() {
  const me = useSession()
  const employee = me.employee_id ?? ''
  const [tab, setTab] = useState('Lembur')
  if (!employee) return <Missing text="Profil karyawan belum tersedia" />
  return (
    <>
      <Heading title={translate("Pengajuan karyawan")} />
      <nav className="actions">
        {['Lembur', 'Reimbursement', 'Kasbon', 'Resign'].map((name) => (
          <button key={name} aria-pressed={name === tab} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </nav>
      {tab === 'Lembur' && (
        <Form
          title={translate("Ajukan lembur")}
          inputs={[
            { key: 'date', label: 'Tanggal', type: 'date' },
            { key: 'start_time', label: 'Mulai', type: 'time' },
            { key: 'end_time', label: 'Selesai', type: 'time' },
            { key: 'reason', label: 'Alasan', type: 'textarea' },
          ]}
          label={translate("Ajukan lembur")}
          submit={(f) => submitRequest('lembur', f, employee)}
        >
          <label className="check">
            <input type="checkbox" name="employee_consent" required /> {translate("Saya menyetujui pelaksanaan lembur ini.")} </label>
        </Form>
      )}
      {tab === 'Reimbursement' && <Receipt employee={employee} />}
      {tab === 'Kasbon' && (
        <Form
          title={translate("Ajukan kasbon")}
          inputs={[
            { key: 'principal', label: 'Pokok kasbon (Rp)', type: 'number', min: 1 },
            { key: 'tenor', label: 'Dicicil berapa bulan (1–24)', type: 'number', min: 1, value: 1 },
            { key: 'reason', label: 'Alasan', type: 'textarea' },
          ]}
          label={translate("Kirim pengajuan")}
          submit={(f) => submitRequest('kasbon', f, employee)}
        />
      )}
      {tab === 'Resign' && (
        <Form
          title={translate("Ajukan pengunduran diri")}
          inputs={[
            { key: 'last_day', label: 'Hari kerja terakhir', type: 'date' },
            { key: 'reason', label: 'Alasan', type: 'textarea' },
          ]}
          label={translate("Kirim pengajuan")}
          submit={(f) => submitRequest('resign', f, employee)}
        />
      )}
      <section className="panel section">
        <h2>{translate("Riwayat pengajuan Anda")}</h2>
        <Rows kind="tasks" scope="me" employee={employee}>
          {(tasks) =>
            tasks.length ? (
              tasks.map((t) => (
                <article key={t.id}>
                  <strong>{t.summary}</strong>
                  <ApprovalTimeline tasks={[t]} />
                </article>
              ))
            ) : (
              <Missing text="Belum ada pengajuan" />
            )
          }
        </Rows>
      </section>
    </>
  )
}

export function Overtime() {
  const me = useSession()
  const [week, setWeek] = useState(localToday)
  const [person, setPerson] = useState('')
  const start = week ? startOfISOWeek(parseISO(week)) : null
  const from = start ? format(start, 'yyyy-MM-dd') : ''
  const to = start ? format(addDays(start, 6), 'yyyy-MM-dd') : ''
  const weekly = useQuery({
    queryKey: ['fase2', 'weekly', from, person, me.role],
    queryFn: () => getWeeklyOvertime(from, person, me.role === 'manajer' ? 'team' : 'admin'),
  })
  return (
    <>
      <Heading title={translate("Rekap lembur")} />
      <People>
        {(people) => (
          <section className="panel section">
            <div className="filters">
              <Field label={translate("Minggu yang memuat tanggal")}>
                <input type="date" value={week} onChange={(e) => setWeek(e.target.value)} />
              </Field>
              <Field label={translate("Karyawan")}>
                <select value={person} onChange={(e) => setPerson(e.target.value)}>
                  <option value="">{translate("Semua karyawan")}</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <h3>{translate("Total per minggu")}</h3>
            <Data query={weekly}>
              {({ data }) => (
                <Table
                  headings={[translate("Awal minggu"), translate("Karyawan"), translate("Total jam")]}
                  numeric={[2]}
                  rows={data.map((r) => ({
                    id: r.employee_id + r.week_start,
                    cells: [
                      date(r.week_start),
                      people.find((p) => p.id === r.employee_id)?.full_name,
                      r.hours,
                    ],
                  }))}
                />
              )}
            </Data>
            <h3>{translate("Rincian pengajuan")}</h3>
            <Rows
              kind="overtime"
              scope={me.role === 'manajer' ? 'team' : 'admin'}
              employee={me.employee_id ?? ''}
            >
              {(all) => {
                const rows = all.filter(
                  (r) => (!person || r.employee_id === person) && (!from || (r.date >= from && r.date <= to)),
                )
                return (
                  <>
                    {rows
                      .filter((r) => r.limit_warning)
                      .map((r) => (
                        <p key={r.id} className="contract-banner amber">
                          {r.limit_warning}
                        </p>
                      ))}
                    <Table
                      headings={[
                        translate("Karyawan"),
                        translate("Tanggal"),
                        translate("Jam lembur"),
                        translate("Durasi (jam)"),
                        translate("Persetujuan karyawan"),
                        translate("Status"),
                      ]}
                      numeric={[3]}
                      rows={rows.map((r) => ({
                        id: r.id,
                        cells: [
                          people.find((p) => p.id === r.employee_id)?.full_name,
                          date(r.date),
                          r.start_time + '–' + r.end_time,
                          r.hours,
                          r.employee_consent ? 'Ya' : 'Belum',
                          <Badge value={r.status} />,
                        ],
                      }))}
                    />
                  </>
                )
              }}
            </Rows>
          </section>
        )}
      </People>
      <Inbox embedded only={['lembur']} />
    </>
  )
}
export function Finance() {
  return (
    <>
      <Heading title={translate("Reimbursement dan kasbon")} />
      <Inbox embedded only={['reimbursement', 'kasbon']} />
      <People>
        {(people) => (
          <>
            <section className="panel section">
              <h2>{translate("Klaim reimbursement")}</h2>
              <Rows kind="claims">
                {(rows) =>
                  rows.length ? (
                    rows.map((r) => (
                      <details key={r.id}>
                        <summary>
                          {people.find((p) => p.id === r.employee_id)?.full_name} · {r.category} ·{' '}
                          {rupiah(r.amount)}
                        </summary>
                        <img className="receipt" alt="Foto struk klaim" src={r.receipt_url} />
                        <p>
                          {r.ocr
                            ? r.ocr.merchant + ' · ' + date(r.ocr.date) + ' · ' + rupiah(r.ocr.amount)
                            : 'Hasil OCR belum tersedia'}
                        </p>
                        <Badge value={r.status} />
                      </details>
                    ))
                  ) : (
                    <Missing text="Belum ada klaim" />
                  )
                }
              </Rows>
            </section>
            <section className="panel section">
              <h2>{translate("Jadwal cicilan")}</h2>
              <Rows kind="loans">
                {(rows) =>
                  rows.length ? (
                    rows.map((r) => (
                      <article className="stack" key={r.id}>
                        <h3>
                          {people.find((p) => p.id === r.employee_id)?.full_name} · {rupiah(r.principal)}
                        </h3>
                        <Badge value={r.status} />
                        <Table
                          headings={[translate("Periode"), translate("Angsuran"), translate("Status")]}
                          numeric={[1]}
                          rows={r.installments.map((i) => ({
                            id: i.period,
                            cells: [i.period, rupiah(i.amount), i.paid ? 'Lunas' : 'Belum dibayar'],
                          }))}
                        />
                      </article>
                    ))
                  ) : (
                    <Missing text="Belum ada kasbon" />
                  )
                }
              </Rows>
            </section>
          </>
        )}
      </People>
    </>
  )
}
