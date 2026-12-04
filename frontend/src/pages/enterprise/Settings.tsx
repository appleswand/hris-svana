import { timestamp } from '../../format'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as api from '../../api/enterprise'
import { Data, Field, Heading, Table, ConfirmDialog } from '../../components/ui'
import { useEnterprise } from '../../components/enterprise-context'
import type { Branding } from '../../types/draft/enterprise'
import { Feedback, Panel, useAction, toggle } from './shared'

export function Brand() {
  const { t } = useEnterprise(),
    query = useQuery({
      queryKey: ['enterprise', 'branding'],
      queryFn: api.getBrand,
    })
  return (
    <>
      <Heading title={t('Identitas merek', 'Brand identity')} />
      <Data query={query}>{(data) => <BrandForm initial={data} />}</Data>
    </>
  )
}
function BrandForm({ initial }: { initial: Branding }) {
  const { t } = useEnterprise(),
    [draft, set] = useState(initial),
    action = useAction()
  const logoValid =
    draft.logo_url === '/icon-192.png' || /^https:\/\//i.test(draft.logo_url)
  return (
    <div className="enterprise-grid">
      <Panel title={t('Branding organisasi', 'Organization branding')}>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            if (logoValid) action.mutate(() => api.setBrand(draft))
          }}
        >
          {(
            [
              'logo_url',
              'primary_color',
              'custom_domain',
              'email_sender_name',
            ] as const
          ).map((key, i) => (
            <Field
              key={key}
              label={
                [
                  t('URL logo', 'Logo URL'),
                  t('Warna utama', 'Primary color'),
                  t('Domain khusus', 'Custom domain'),
                  t('Nama pengirim email', 'Email sender name'),
                ][i]
              }
            >
              <input
                required
                type={i === 1 ? 'color' : 'text'}
                pattern={
                  key === 'logo_url'
                    ? 'https://.+|/icon-192.png'
                    : key === 'custom_domain'
                      ? '[A-Za-z0-9.-]+[.][A-Za-z]{2,}'
                      : undefined
                }
                value={draft[key]}
                onChange={(e) => set({ ...draft, [key]: e.target.value })}
              />
            </Field>
          ))}
          <button disabled={action.isPending || !logoValid}>
            {t('Simpan branding', 'Save branding')}
          </button>
          <Feedback action={action} />
        </form>
      </Panel>
      <section
        className="panel section stack"
        style={{ '--brand': draft.primary_color } as React.CSSProperties}
      >
        <h2>{t('Pratinjau langsung', 'Live preview')}</h2>
        {logoValid && (
          <img width="60" height="60" src={draft.logo_url} alt="Logo" />
        )}
        <strong>{draft.email_sender_name}</strong>
        <small>{draft.custom_domain}</small>
        <span className="button primary">{t('Masuk', 'Sign in')}</span>
      </section>
    </div>
  )
}
export function Developer() {
  const { t } = useEnterprise(),
    q = useQuery({
      queryKey: ['enterprise', 'developer'],
      queryFn: api.developer,
    }),
    action = useAction()
  const [name, setName] = useState(''),
    [scopes, setScopes] = useState<string[]>([]),
    [url, setUrl] = useState(''),
    [events, setEvents] = useState<string[]>([]),
    [secret, setSecret] = useState(''),
    [revoke, setRevoke] = useState('')
  return (
    <div className="stack">
      <Heading title={t('Pengembang', 'Developer tools')} />
      <Feedback action={action} />
      <Panel title={t('Kunci API', 'API keys')}>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            setSecret('')
            action.mutate(async () => {
              const response = await api.createKey(name, scopes)
              setSecret(response.secret)
              setName('')
              setScopes([])
            })
          }}
        >
          <Field label={t('Nama kunci', 'Key name')}>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Choices
            label="Scopes"
            choices={['employees.read', 'attendance.read', 'payroll.read']}
            selected={scopes}
            onChange={setScopes}
          />
          <button disabled={action.isPending || !scopes.length}>
            {t('Buat kunci', 'Create key')}
          </button>
        </form>
        {secret && (
          <section role="status">
            <strong>
              {t(
                'Salin sekarang. Kunci hanya tampil sekali.',
                'Copy now. This key is shown once.',
              )}
            </strong>
            <pre className="secret">{secret}</pre>
            <button onClick={() => setSecret('')}>
              {t('Tutup', 'Dismiss')}
            </button>
          </section>
        )}
        <Data query={q}>
          {(d) => (
            <Table
              headings={[
                t('Nama', 'Name'),
                'Prefix',
                'Scopes',
                t('Dibuat', 'Created'),
                t('Penggunaan terakhir', 'Last used'),
                '',
              ]}
              rows={d.keys.map((k) => ({
                id: k.id,
                cells: [
                  k.name,
                  k.prefix,
                  k.scopes.join(', '),
                  timestamp(k.created_at),
                  timestamp(k.last_used_at),
                  <button onClick={() => setRevoke(k.id)}>
                    {t('Cabut', 'Revoke')}
                  </button>,
                ],
              }))}
            />
          )}
        </Data>
      </Panel>
      <ConfirmDialog
        open={!!revoke}
        title={t('Cabut kunci API?', 'Revoke API key?')}
        busy={action.isPending}
        onCancel={() => setRevoke('')}
        onConfirm={() =>
          action.mutate(async () => {
            await api.revokeKey(revoke)
            setRevoke('')
            setSecret('')
          })
        }
      />
      <Panel title="Webhook">
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            action.mutate(async () => {
              await api.createHook(url, events)
              setUrl('')
              setEvents([])
            })
          }}
        >
          <Field label="URL HTTPS">
            <input
              type="url"
              pattern="https://.+"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </Field>
          <Choices
            label={t('Peristiwa', 'Events')}
            choices={['employee.updated', 'payroll.locked', 'leave.approved']}
            selected={events}
            onChange={setEvents}
          />
          <button disabled={action.isPending || !events.length}>
            {t('Tambah webhook', 'Add webhook')}
          </button>
        </form>
        <Data query={q}>
          {(d) => (
            <Table
              headings={[
                'URL',
                'Events',
                'Status',
                t('Status terakhir', 'Last delivery'),
                '',
              ]}
              rows={d.hooks.map((h) => ({
                id: h.id,
                cells: [
                  h.url,
                  h.events.join(', '),
                  h.active ? t('Aktif', 'Active') : t('Nonaktif', 'Inactive'),
                  h.last_status ?? '—',
                  <div className="actions">
                    <button
                      disabled={action.isPending || !h.active}
                      onClick={() =>
                        action.mutate(() => api.updateHook(h, true))
                      }
                    >
                      {t('Uji kirim', 'Test delivery')}
                    </button>
                    <button
                      disabled={action.isPending}
                      onClick={() =>
                        action.mutate(() => api.updateHook(h, false))
                      }
                    >
                      {h.active
                        ? t('Nonaktifkan', 'Disable')
                        : t('Aktifkan', 'Enable')}
                    </button>
                  </div>,
                ],
              }))}
            />
          )}
        </Data>
      </Panel>
    </div>
  )
}
function Choices({
  label,
  choices,
  selected,
  onChange,
}: {
  label: string
  choices: string[]
  selected: string[]
  onChange: (v: string[]) => void
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {choices.map((c) => (
        <label className="check" key={c}>
          <input
            type="checkbox"
            checked={selected.includes(c)}
            onChange={() => onChange(toggle(selected, c))}
          />
          {c}
        </label>
      ))}
    </fieldset>
  )
}
