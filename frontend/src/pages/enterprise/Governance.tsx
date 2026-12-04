import { timestamp, date } from '../../format'
import { Pagination } from '../../components/Pagination'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as api from '../../api/enterprise'
import { Data, Field, Heading, Table, exportCsv } from '../../components/ui'
import { DataTable } from '../../components/DataTable'
import { useSession } from '../../components/session'
import { useEnterprise } from '../../components/enterprise-context'
import { Feedback, Panel, useAction } from './shared'
import type { AuditLog, DataSubjectRequest } from '../../types/draft/enterprise'

export function Audit() {
  const { scope, t } = useEnterprise(),
    [filters, setFilters] = useState<api.AuditFilters>({}),
    [page, setPage] = useState(1),
    action = useAction()
  const query = useQuery({
    queryKey: ['enterprise', 'audit', scope, filters, page],
    queryFn: () => api.getAudit({ ...filters, entity_id: scope }, page),
  })
  const labels = [
    t('Waktu', 'Time'),
    t('Pelaku', 'Actor'),
    t('Aksi', 'Action'),
    t('Entitas', 'Entity'),
    'IP',
    t('Ringkasan', 'Summary'),
  ]
  const keys = [
    'at',
    'actor_name',
    'action',
    'entity',
    'ip',
    'summary',
  ] as const
  return (
    <>
      <Heading title={t('Log audit', 'Audit log')} />
      <Panel title={t('Aktivitas tercatat', 'Recorded activity')}>
        <div className="filters">
          {(['actor', 'action', 'entity', 'from', 'to'] as const).map(
            (k, i) => (
              <Field
                key={k}
                label={
                  [
                    labels[1],
                    labels[2],
                    labels[3],
                    t('Dari', 'From'),
                    t('Sampai', 'To'),
                  ][i]
                }
              >
                <input
                  type={i >= 3 ? 'date' : 'text'}
                  value={filters[k] ?? ''}
                  onChange={(e) => {
                    setPage(1)
                    setFilters({ ...filters, [k]: e.target.value })
                  }}
                />
              </Field>
            ),
          )}
        </div>
        <button
          disabled={action.isPending}
          onClick={() =>
            action.mutate(async () => {
              const rows: string[][] = []
              for (let p = 1; ; p++) {
                const result = await api.getAudit(
                  { ...filters, entity_id: scope },
                  p,
                )
                rows.push(...result.data.map((r) => keys.map((k) => r[k])))
                if (!result.data.length || rows.length >= result.meta.total)
                  break
              }
              exportCsv(labels, rows, 'audit.csv')
            })
          }
        >
          {t('Ekspor semua hasil', 'Export all results')}
        </button>
        <Feedback action={action} />
        <Data query={query}>
          {({ data, meta }) => (
            <>
              <DataTable<AuditLog>
                serverPage
                rows={data}
                columns={keys.map((k, i) => ({
                  title: labels[i],
                  value: (r) => r[k],
                }))}
                name="audit-page.csv"
              />
              <div className="pagination">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  ←
                </button>
                <span>
                  {page} / {Math.max(1, Math.ceil(meta.total / meta.per_page))}
                </span>
                <button
                  disabled={page * meta.per_page >= meta.total}
                  onClick={() => setPage(page + 1)}
                >
                  →
                </button>
              </div>
            </>
          )}
        </Data>
      </Panel>
    </>
  )
}
export function Privacy({ personal = false }: { personal?: boolean }) {
  const { t } = useEnterprise(),
    me = useSession(),
    action = useAction()
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['enterprise', 'privacy', personal, me.user_id, page],
    queryFn: () =>
      api.privacy(personal ? (me.employee_id ?? me.user_id) : undefined, page),
  })
  const [kind, setKind] = useState<DataSubjectRequest['kind']>('akses'),
    [detail, setDetail] = useState(''),
    [severity, setSeverity] = useState('sedang')
  return (
    <div className="stack">
      <Heading title={t('Pusat privasi', 'Privacy center')} />
      <Feedback action={action} />
      {personal && (
        <Panel title={t('Permintaan data pribadi', 'Personal data request')}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              action.mutate(async () => {
                await api.submitRequest(
                  me.employee_id ?? me.user_id,
                  kind,
                  detail,
                )
                setDetail('')
              })
            }}
          >
            <Field label={t('Jenis permintaan', 'Request type')}>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
              >
                {['akses', 'koreksi', 'hapus', 'tarik_persetujuan'].map(
                  (k, i) => (
                    <option key={k} value={k}>
                      {
                        [
                          t('Salinan data', 'Data copy'),
                          t('Koreksi', 'Correction'),
                          t('Penghapusan', 'Deletion'),
                          t('Tarik persetujuan', 'Withdraw consent'),
                        ][i]
                      }
                    </option>
                  ),
                )}
              </select>
            </Field>
            <Field label={t('Rincian', 'Details')}>
              <textarea
                required={kind === 'koreksi'}
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
              />
            </Field>
            <button disabled={action.isPending}>
              {t('Kirim permintaan', 'Submit request')}
            </button>
          </form>
        </Panel>
      )}
      <Data query={query}>
        {(d) => (
          <>
            <Panel title={t('Antrean permintaan', 'Request queue')}>
              <Table
                headings={[
                  t('Karyawan', 'Employee'),
                  t('Jenis', 'Type'),
                  t('Rincian', 'Details'),
                  t('Tenggat', 'Due date'),
                  'Status',
                ]}
                rows={d.requests.data.map((r) => ({
                  id: r.id,
                  cells: [
                    r.employee_id,
                    r.kind,
                    r.detail ?? '—',
                    date(r.due_date),
                    <>
                      {r.status}{' '}
                      {!personal && r.status === 'diajukan' && (
                        <button
                          disabled={action.isPending}
                          onClick={() =>
                            action.mutate(() =>
                              api.handleRequest(r.id, me.user_id),
                            )
                          }
                        >
                          {t('Tangani', 'Handle')}
                        </button>
                      )}
                    </>,
                  ],
                }))}
              />
            </Panel>
            <Panel title={t('Catatan persetujuan', 'Consent records')}>
              <Table
                headings={[
                  t('Karyawan', 'Employee'),
                  t('Tujuan', 'Purpose'),
                  t('Persetujuan', 'Consent'),
                  t('Waktu', 'Time'),
                ]}
                rows={d.consents.data.map((r) => ({
                  id: r.employee_id + r.purpose,
                  cells: [
                    r.employee_id,
                    r.purpose,
                    r.granted ? t('Ya', 'Yes') : t('Tidak', 'No'),
                    timestamp(r.at),
                  ],
                }))}
              />
            </Panel>
            {!personal && (
              <>
                <Panel title={t('Masa simpan', 'Retention periods')}>
                  {d.retention.map((r) => (
                    <form
                      key={r.data_category}
                      className="filters"
                      onSubmit={(e) => {
                        e.preventDefault()
                        const years = Number(
                          new FormData(e.currentTarget).get('years'),
                        )
                        action.mutate(() =>
                          api.saveRetention(r.data_category, years),
                        )
                      }}
                    >
                      <Field
                        label={r.data_category + ' · ' + t('tahun', 'years')}
                      >
                        <input
                          type="number"
                          min="0"
                          required
                          name="years"
                          defaultValue={r.keep_years}
                        />
                      </Field>
                      <button disabled={action.isPending}>
                        {t('Simpan', 'Save')}
                      </button>
                    </form>
                  ))}
                </Panel>
                <Panel title={t('Insiden kebocoran', 'Data incidents')}>
                  <Field label={t('Keparahan', 'Severity')}>
                    <select
                      value={severity}
                      onChange={(e) => setSeverity(e.target.value)}
                    >
                      {['rendah', 'sedang', 'tinggi'].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </Field>
                  <button
                    disabled={action.isPending}
                    onClick={() => action.mutate(() => api.incident(severity))}
                  >
                    {t('Catat insiden', 'Record incident')}
                  </button>
                  <Table
                    headings={[
                      t('Terdeteksi', 'Detected'),
                      t('Keparahan', 'Severity'),
                      'Status',
                      t('Diberitahukan', 'Notified'),
                    ]}
                    rows={d.incidents.data.map((r) => ({
                      id: r.id,
                      cells: [
                        timestamp(r.detected_at),
                        r.severity,
                        r.status,
                        timestamp(r.notified_at),
                      ],
                    }))}
                  />
                </Panel>
              </>
            )}
            <Pagination
              page={page}
              size={50}
              total={Math.max(
                d.requests.meta.total,
                d.consents.meta.total,
                d.incidents.meta.total,
              )}
              onPage={setPage}
            />
          </>
        )}
      </Data>
    </div>
  )
}
