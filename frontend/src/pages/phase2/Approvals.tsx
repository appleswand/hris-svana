import { translate } from '../../i18n'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { decideTasks, saveRow } from '../../api/phase2'
import { getPositions } from '../../api/employees'
import { Badge, Data, Field, Heading, Table } from '../../components/ui'
import { useSession } from '../../components/session'
import type { ApprovalFlow, ApprovalStep, RequestType } from '../../types/draft'
import { Action, ApprovalTimeline, Form, Missing, People, Rows, approvers, labels, value } from './shared'

const step = (): ApprovalStep => ({
  order: 1,
  approver_kind: 'atasan_langsung',
  approver_ref: null,
  condition: null,
})

function FlowEditor({ current, close }: { current?: ApprovalFlow; close: () => void }) {
  const [steps, setSteps] = useState<ApprovalStep[]>(current?.steps ?? [step()])
  const [sample, setSample] = useState('')
  const [amount, setAmount] = useState(0)
  const positions = useQuery({ queryKey: ['positions'], queryFn: getPositions })
  function change(index: number, patch: Partial<ApprovalStep>) {
    setSteps((old) => old.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }
  return (
    <People>
      {(people) => (
        <Data query={positions}>
          {({ data: jobs }) => (
            <Form
              title={translate("Editor alur")}
              inputs={[
                { key: 'name', label: 'Nama alur', value: current?.name },
                {
                  key: 'request_type',
                  label: 'Jenis pengajuan',
                  choices: Object.entries(labels).map(([value, label]) => ({ value, label })),
                  value: current?.request_type,
                },
                {
                  key: 'active',
                  label: 'Status alur',
                  choices: ['Aktif', 'Nonaktif'],
                  value: current?.active === false ? 'Nonaktif' : 'Aktif',
                },
              ]}
              submit={(form) =>
                saveRow(
                  'flows',
                  {
                    name: value(form, 'name'),
                    request_type: value(form, 'request_type') as RequestType,
                    active: value(form, 'active') === 'Aktif',
                    steps: steps.map((item, i) => ({ ...item, order: i + 1 })),
                  },
                  current?.id,
                )
              }
              after={close}
            >
              <div className="stack wide">
                {steps.map((item, i) => (
                  <fieldset className="panel section" key={i}>
                    <legend>{translate("Langkah")} {i + 1}</legend>
                    <Field label={translate("Penyetuju")}>
                      <select
                        value={item.approver_kind}
                        onChange={(e) =>
                          change(i, {
                            approver_kind: e.target.value as ApprovalStep['approver_kind'],
                            approver_ref: null,
                          })
                        }
                      >
                        {Object.entries(approvers).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {['orang', 'jabatan'].includes(item.approver_kind) && (
                      <Field label={translate("Tujuan persetujuan")}>
                        <select
                          required
                          value={item.approver_ref ?? ''}
                          onChange={(e) => change(i, { approver_ref: e.target.value })}
                        >
                          <option value="">{translate("Pilih tujuan")}</option>
                          {(item.approver_kind === 'orang'
                            ? people.map((p) => ({ id: p.id, name: p.full_name }))
                            : jobs
                          ).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <Field label={translate("Jika nominal lebih dari (opsional)")}>
                      <input
                        type="number"
                        min="0"
                        value={item.condition?.value ?? ''}
                        onChange={(e) =>
                          change(i, {
                            condition: e.target.value
                              ? { field: 'nominal', op: '>', value: Number(e.target.value) }
                              : null,
                          })
                        }
                      />
                    </Field>
                    <button
                      type="button"
                      disabled={steps.length === 1}
                      onClick={() => setSteps(steps.filter((_, n) => n !== i))}
                    > {translate("Hapus langkah")} </button>
                  </fieldset>
                ))}
                <button type="button" onClick={() => setSteps([...steps, step()])}> {translate("Tambah langkah")} </button>
                <h3>{translate("Pratinjau alur")}</h3>
                <Field label={translate("Contoh karyawan")}>
                  <select value={sample} onChange={(e) => setSample(e.target.value)}>
                    <option value="">{translate("Pilih karyawan")}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={translate("Nominal contoh")}>
                  <input
                    type="number"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                  />
                </Field>
                {sample && (
                  <ApprovalTimeline
                    names={Object.fromEntries([
                      ...people.map((p) => [p.id, p.full_name]),
                      ...jobs.map((p) => [p.id, p.name]),
                      [
                        'atasan_langsung',
                        people.find(
                          (p) => p.id === people.find((employee) => employee.id === sample)?.manager_id,
                        )?.full_name ?? 'Atasan belum ditetapkan',
                      ],
                    ])}
                    steps={steps
                      .map((item, i) => ({ ...item, order: i + 1 }))
                      .filter((item) => !item.condition || amount > item.condition.value)}
                  />
                )}
                <button type="button" onClick={close}> {translate("Tutup editor")} </button>
              </div>
            </Form>
          )}
        </Data>
      )}
    </People>
  )
}

export function Flows() {
  const [edit, setEdit] = useState<ApprovalFlow | 'new'>()
  const [type, setType] = useState('')
  return (
    <>
      <Heading
        title={translate("Alur persetujuan")}
        action={
          <button className="primary" onClick={() => setEdit('new')}> {translate("Buat alur")} </button>
        }
      />
      {edit && (
        <FlowEditor
          key={edit === 'new' ? 'new' : edit.id}
          current={edit === 'new' ? undefined : edit}
          close={() => setEdit(undefined)}
        />
      )}
      <section className="panel section">
        <Field label={translate("Jenis pengajuan")}>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{translate("Semua jenis")}</option>
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Rows kind="flows">
          {(rows) => (
            <Table
              headings={[translate("Alur"), translate("Jenis"), translate("Langkah"), translate("Status"), translate("Tindakan")]}
              rows={rows
                .filter((r) => !type || r.request_type === type)
                .map((r) => ({
                  id: r.id,
                  cells: [
                    r.name,
                    labels[r.request_type],
                    <ApprovalTimeline steps={r.steps} />,
                    r.active ? 'Aktif' : 'Nonaktif',
                    <button onClick={() => setEdit(r)}>{translate("Ubah")}</button>,
                  ],
                }))}
            />
          )}
        </Rows>
      </section>
    </>
  )
}

export function Inbox({
  only,
  embedded = false,
  pending = false,
}: {
  only?: RequestType[]
  embedded?: boolean
  pending?: boolean
}) {
  const me = useSession()
  const scope = me.role === 'manajer' ? 'team' : 'admin'
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  return (
    <>
      {!embedded && <Heading title={translate("Kotak masuk persetujuan")} />}
      <section className="panel section">
        <Field label={translate("Jenis pengajuan")}>
          <select
            value={filter}
            onChange={(e) => {
              setSelected([])
              setFilter(e.target.value)
            }}
          >
            <option value="">{translate("Semua jenis")}</option>
            {Object.entries(labels)
              .filter(([key]) => !only || only.includes(key as RequestType))
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </Field>
        <Rows kind="tasks" scope={scope} employee={me.employee_id ?? ''}>
          {(tasks) => (
            <Rows kind="overtime" scope={scope} employee={me.employee_id ?? ''}>
              {(overtime) => {
                const rows = tasks.filter(
                  (t) =>
                    (!pending || t.status === 'menunggu') &&
                    (!only || only.includes(t.request_type)) &&
                    (!filter || t.request_type === filter),
                )
                const chosen = rows.filter((t) => selected.includes(t.id) && t.status === 'menunggu')
                const blocked = chosen.some(
                  (t) =>
                    t.request_type === 'lembur' &&
                    !overtime.find((r) => r.id === t.request_id)?.employee_consent,
                )
                return (
                  <>
                    {rows.length ? (
                      <Table
                        headings={[translate("Pilih"), translate("Pengajuan"), translate("Tahapan"), translate("Status")]}
                        rows={rows.map((t) => ({
                          id: t.id,
                          cells: [
                            <label className="check">
                              <input
                                type="checkbox"
                                aria-label={'Pilih ' + t.summary}
                                disabled={t.status !== 'menunggu' || me.role === 'owner'}
                                checked={chosen.some((r) => r.id === t.id)}
                                onChange={(e) =>
                                  setSelected(
                                    e.target.checked
                                      ? [...selected, t.id]
                                      : selected.filter((id) => id !== t.id),
                                  )
                                }
                              />
                            </label>,
                            <div>
                              <strong>{t.summary}</strong>
                              <p>{labels[t.request_type]}</p>
                            </div>,
                            <ApprovalTimeline tasks={[t]} />,
                            <Badge value={t.status} />,
                          ],
                        }))}
                      />
                    ) : (
                      <Missing text="Belum ada tugas persetujuan" />
                    )}
                    {me.role !== 'owner' && (
                      <div className="actions">
                        {(['disetujui', 'ditolak'] as const).map((status) => (
                          <Action
                            key={status}
                            label={(status === 'disetujui' ? 'Setujui' : 'Tolak') + ' pilihan'}
                            disabled={!chosen.length || (status === 'disetujui' && blocked)}
                            perform={async () => {
                              await decideTasks(
                                chosen.map((t) => t.id),
                                status,
                              )
                              setSelected([])
                            }}
                          />
                        ))}
                      </div>
                    )}
                    {blocked && <p role="status">{translate("Persetujuan karyawan diperlukan untuk lembur.")}</p>}
                  </>
                )
              }}
            </Rows>
          )}
        </Rows>
      </section>
    </>
  )
}
