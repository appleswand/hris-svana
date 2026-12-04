import { timestamp } from '../../format'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as api from '../../api/enterprise'
import { Badge, Data, Field, Heading, Table } from '../../components/ui'
import { useEnterprise } from '../../components/enterprise-context'
import { Feedback, Panel, toggle, useAction } from './shared'
import type { RoleDef, SsoSettings } from '../../types/draft/enterprise'

export function Integrations() {
  const { t } = useEnterprise(),
    action = useAction()
  const query = useQuery({
    queryKey: ['enterprise', 'integrations'],
    queryFn: api.integrations,
  })
  return (
    <>
      <Heading title={t('Marketplace integrasi', 'Integration marketplace')} />
      <Feedback action={action} />
      <Data query={query}>
        {(rows) => (
          <div className="enterprise-grid">
            {rows.map((r) => (
              <Panel key={r.id} title={r.provider}>
                <small>{r.category}</small>
                <Badge value={r.status} />
                <p>
                  {t('Sinkron terakhir', 'Last sync')} ·{' '}
                  {timestamp(r.last_sync_at)}
                </p>
                {r.error_message && (
                  <details>
                    <summary>{t('Log error', 'Error log')}</summary>
                    {r.error_message}
                  </details>
                )}
                <button
                  disabled={action.isPending}
                  onClick={() =>
                    action.mutate(() =>
                      api.connect(r.id, r.status !== 'tersambung'),
                    )
                  }
                >
                  {r.status === 'tersambung'
                    ? t('Putuskan', 'Disconnect')
                    : t('Sambungkan', 'Connect')}
                </button>
              </Panel>
            ))}
          </div>
        )}
      </Data>
    </>
  )
}
const permissions = [
  'employees.read',
  'employees.write',
  'payroll.read',
  'audit.read',
]
export function Roles() {
  const { t } = useEnterprise(),
    action = useAction()
  const query = useQuery({
    queryKey: ['enterprise', 'roles'],
    queryFn: api.getRoles,
  })
  const [draft, setDraft] = useState<RoleDef>()
  return (
    <>
      <Heading
        title={t('Peran dan izin', 'Roles and permissions')}
        action={
          <button
            onClick={() =>
              setDraft({
                id: '',
                is_system: false,
                name: '',
                permissions: [],
                field_rules: [
                  { entity: 'employee', field: 'email', access: 'tersamar' },
                ],
              })
            }
          >
            {t('Buat peran khusus', 'Create custom role')}
          </button>
        }
      />
      <Data query={query}>
        {(rows) => (
          <Table
            headings={[
              t('Peran', 'Role'),
              ...permissions,
              t('Aturan field', 'Field rules'),
            ]}
            rows={rows.map((r) => ({
              id: r.id,
              cells: [
                r.name,
                ...permissions.map((p) => (
                  <input
                    aria-label={r.name + ' ' + p}
                    type="checkbox"
                    disabled={action.isPending}
                    checked={r.permissions.includes(p)}
                    onChange={() =>
                      action.mutate(() =>
                        api.saveRole({
                          ...r,
                          permissions: toggle(r.permissions, p),
                        }),
                      )
                    }
                  />
                )),
                <button onClick={() => setDraft(structuredClone(r))}>
                  {t('Atur', 'Configure')}
                </button>,
              ],
            }))}
          />
        )}
      </Data>
      {draft && (
        <Panel title={t('Editor peran', 'Role editor')}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              action.mutate(async () => {
                await api.saveRole(draft)
                setDraft(undefined)
              })
            }}
          >
            <Field label={t('Nama', 'Name')}>
              <input
                required
                value={draft.name}
                readOnly={draft.is_system}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            {permissions.map((p) => (
              <label key={p}>
                <input
                  type="checkbox"
                  checked={draft.permissions.includes(p)}
                  onChange={() =>
                    setDraft({
                      ...draft,
                      permissions: toggle(draft.permissions, p),
                    })
                  }
                />{' '}
                {p}
              </label>
            ))}
            {['email', 'phone_wa', 'bank_account'].map((field) => {
              const rule = draft.field_rules.find((r) => r.field === field)
              return (
                <Field key={field} label={'employee.' + field}>
                  <select
                    value={rule?.access ?? 'sembunyi'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        field_rules: [
                          ...draft.field_rules.filter((r) => r.field !== field),
                          {
                            entity: 'employee',
                            field,
                            access: e.target
                              .value as RoleDef['field_rules'][number]['access'],
                          },
                        ],
                      })
                    }
                  >
                    {['sembunyi', 'tersamar', 'lihat', 'ubah'].map((v, i) => (
                      <option key={v} value={v}>
                        {t(v, ['Hidden', 'Masked', 'Read', 'Edit'][i])}
                      </option>
                    ))}
                  </select>
                </Field>
              )
            })}
            <h3>{t('Lihat sebagai peran ini', 'Preview as this role')}</h3>
            {draft.field_rules
              .filter((r) => r.access !== 'sembunyi')
              .map((r) => (
                <Field key={r.field} label={r.field}>
                  <input
                    key={r.access}
                    readOnly={r.access !== 'ubah'}
                    defaultValue={
                      r.access === 'tersamar'
                        ? '••••••'
                        : ({
                            email: 'contoh@example.com',
                            phone_wa: '0800000000',
                            bank_account: '********1234',
                          }[r.field] ?? '—')
                    }
                  />
                </Field>
              ))}
            <button disabled={action.isPending}>{t('Simpan', 'Save')}</button>
          </form>
        </Panel>
      )}
      <Feedback action={action} />
    </>
  )
}
export function Sso() {
  const { t } = useEnterprise(),
    q = useQuery({ queryKey: ['enterprise', 'sso'], queryFn: api.getSso })
  return (
    <>
      <Heading title={t('Pengaturan SSO', 'SSO settings')} />
      <Data query={q}>{(data) => <SsoForm initial={data} />}</Data>
    </>
  )
}
function SsoForm({ initial }: { initial: SsoSettings }) {
  const { t } = useEnterprise(),
    [data, set] = useState(initial),
    a = useAction()
  return (
    <Panel title={t('Kebijakan masuk', 'Sign-in policy')}>
      {(['providers', 'two_step_roles'] as const).map((key) => (
        <fieldset key={key}>
          <legend>
            {key === 'providers'
              ? t('Penyedia SSO', 'SSO providers')
              : t('Wajib dua langkah per peran', 'Require two steps by role')}
          </legend>
          {(key === 'providers'
            ? ['Google', 'Microsoft']
            : ['admin_hr', 'manajer', 'owner', 'karyawan']
          ).map((v) => (
            <label key={v} className="check">
              <input
                type="checkbox"
                checked={data[key].includes(v)}
                onChange={() => set({ ...data, [key]: toggle(data[key], v) })}
              />
              {v}
            </label>
          ))}
        </fieldset>
      ))}
      <button
        disabled={a.isPending}
        onClick={() => a.mutate(() => api.setSso(data))}
      >
        {t('Simpan kebijakan', 'Save policy')}
      </button>
      <Feedback action={a} />
    </Panel>
  )
}
