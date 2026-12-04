import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as api from '../../api/enterprise'
import { Data, Field, Heading, MoneyText, Table } from '../../components/ui'
import { useEnterprise } from '../../components/enterprise-context'
import { Panel, Feedback, useAction, toggle } from './shared'
import type { Simulation } from '../../types/draft/enterprise'

export function Consolidation() {
  const { scope, t } = useEnterprise()
  const query = useQuery({
    queryKey: ['enterprise', 'summary', scope],
    queryFn: () => api.summary(scope),
  })
  const entities = useQuery({
    queryKey: ['enterprise', 'entities'],
    queryFn: api.getEntities,
  })
  return (
    <>
      <Heading title={t('Dashboard konsolidasi', 'Consolidated dashboard')} />
      <Data query={entities}>
        {(names) => (
          <Data query={query}>
            {(data) => {
              const headings = [
                t('Entitas', 'Entity'),
                t('Karyawan', 'Headcount'),
                t('Biaya payroll', 'Payroll cost'),
                'Turnover',
                t('Isu kritis', 'Critical issues'),
              ]
              return (
                <Panel title={t('Perbandingan entitas', 'Entity comparison')}>
                  <Table
                    headings={headings}
                    numeric={[1, 2, 3, 4]}
                    rows={[
                      ...data.entities,
                      { entity_id: 'all', ...data.totals },
                    ].map((r) => ({
                      id: r.entity_id,
                      cells: [
                        names.find((e) => e.id === r.entity_id)?.name ??
                          'Total',
                        r.headcount,
                        <MoneyText value={r.payroll_total} />,
                        r.turnover_rate + '%',
                        r.compliance_critical,
                      ],
                    }))}
                  />
                </Panel>
              )
            }}
          </Data>
        )}
      </Data>
    </>
  )
}
export function Analytics() {
  const { scope, t } = useEnterprise()
  const risks = useQuery({
    queryKey: ['enterprise', 'risk', scope],
    queryFn: () => api.risk(scope),
  })
  const saved = useQuery({
    queryKey: ['enterprise', 'simulations', scope],
    queryFn: () => api.simulations(scope),
  })
  const [unit, setUnit] = useState(''),
    [name, setName] = useState(''),
    [kind, setKind] =
      useState<Simulation['inputs'][number]['kind']>('kenaikan_umk'),
    [value, setValue] = useState(1)
  const [additional, setAdditional] = useState<Simulation['inputs']>([])
  const [preview, setPreview] = useState<Simulation>(),
    [selected, setSelected] = useState<string[]>([])
  const action = useAction()
  return (
    <div className="stack">
      <Heading title={t('Analitik tenaga kerja', 'Workforce analytics')} />
      <Panel title={t('Risiko resign per unit', 'Attrition risk by unit')}>
        <small>{t('Skor berbasis aturan', 'Rule-based score')}</small>
        <p>
          {t(
            'Perkiraan berbasis aturan, bukan kepastian. Jangan dipakai sebagai dasar sanksi.',
            'Forecast only. Do not use as grounds for sanctions.',
          )}
        </p>
        <Data query={risks}>
          {(rows) => (
            <>
              <div className="risk-grid">
                {Array.from(new Set(rows.map((r) => r.org_unit_id))).map(
                  (id) => {
                    const items = rows.filter((r) => r.org_unit_id === id)
                    const level = ['tinggi', 'sedang', 'rendah'].find((l) =>
                      items.some((r) => r.risk === l),
                    )
                    return (
                      <button
                        key={id}
                        className={
                          'badge ' +
                          (level === 'tinggi'
                            ? 'red'
                            : level === 'sedang'
                              ? 'amber'
                              : 'green')
                        }
                        aria-pressed={id === unit}
                        onClick={() => setUnit(id)}
                      >
                        {rows.find((r) => r.org_unit_id === id)?.org_unit_name ?? id} · {level}
                      </button>
                    )
                  },
                )}
              </div>
              {rows
                .filter((r) => r.org_unit_id === unit)
                .flatMap((r) =>
                  r.factors.map((f) => (
                    <p key={r.employee_id + f.label}>
                      {f.label} · {f.weight}
                    </p>
                  )),
                )}
            </>
          )}
        </Data>
      </Panel>
      <Panel title={t('Simulasi biaya', 'Cost simulation')}>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault()
            action.mutate(async () =>
              setPreview(
                await api.runSimulation(name, [
                  ...additional,
                  { kind, value, scope },
                ]),
              ),
            )
          }}
        >
          <Field label={t('Nama simulasi', 'Scenario name')}>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t('Skenario', 'Scenario')}>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
            >
              {['kenaikan_umk', 'tambah_karyawan', 'kenaikan_gaji'].map(
                (k, i) => (
                  <option key={k} value={k}>
                    {
                      [
                        t('Kenaikan UMK', 'Minimum wage increase'),
                        t('Tambah karyawan', 'Add employees'),
                        t('Kenaikan gaji', 'Salary increase'),
                      ][i]
                    }
                  </option>
                ),
              )}
            </select>
          </Field>
          <Field
            label={
              kind === 'tambah_karyawan' ? t('Jumlah orang', 'Headcount') : '%'
            }
          >
            <input
              type="number"
              required
              min={0.01}
              step={kind === 'tambah_karyawan' ? 1 : 0.01}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
            />
          </Field>
          <button
            type="button"
            disabled={!(value > 0)}
            onClick={() =>
              setAdditional([...additional, { kind, value, scope }])
            }
          >
            {t('Tambahkan parameter', 'Add parameter')}
          </button>
          <button className="primary" disabled={action.isPending}>
            {t('Jalankan simulasi', 'Run simulation')}
          </button>
        </form>
        {additional.map((input, index) => (
          <div key={index}>
            {input.kind} · {input.value}{' '}
            <button
              onClick={() =>
                setAdditional(additional.filter((_, i) => i !== index))
              }
            >
              {t('Hapus parameter', 'Remove parameter')}
            </button>
          </div>
        ))}
        {preview && (
          <>
            <Result data={preview} />
            <button
              disabled={action.isPending}
              onClick={() => action.mutate(() => api.saveSimulation(preview))}
            >
              {t('Simpan simulasi', 'Save simulation')}
            </button>
          </>
        )}
        <Feedback action={action} />
      </Panel>
      <Panel
        title={t('Bandingkan simulasi tersimpan', 'Compare saved scenarios')}
      >
        <Data query={saved}>
          {(rows) => (
            <>
              {rows.map((s) => (
                <label key={s.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(s.id)}
                    onChange={() => setSelected(toggle(selected, s.id))}
                  />{' '}
                  {s.name}
                </label>
              ))}
              <div className="enterprise-grid">
                {rows
                  .filter((s) => selected.includes(s.id))
                  .map((s) => (
                    <Result key={s.id} data={s} />
                  ))}
              </div>
            </>
          )}
        </Data>
      </Panel>
    </div>
  )
}
function Result({ data }: { data: Simulation }) {
  const { t } = useEnterprise()
  return (
    <section>
      <h3>{data.name}</h3>
      <Table
        headings={[
          t('Cakupan', 'Scope'),
          t('Sebelum', 'Before'),
          t('Sesudah', 'After'),
        ]}
        numeric={[1, 2]}
        rows={[
          {
            name: 'Total',
            before: data.result.monthly_cost_before,
            after: data.result.monthly_cost_after,
          },
          ...data.result.by_entity,
          ...data.result.by_unit,
        ].map((r, i) => ({
          id: String(i),
          cells: [
            r.name,
            <MoneyText value={r.before} />,
            <MoneyText value={r.after} />,
          ],
        }))}
      />
      {data.result.notes.map((n) => (
        <small key={n}>{n}</small>
      ))}
    </section>
  )
}
