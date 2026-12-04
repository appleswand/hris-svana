import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Data, Heading, Table, Field, ConfirmDialog } from '../../components/ui'
import { Form, Missing, value } from '../phase2/shared'
import { getWallet, quoteEwa, confirmEwa, donate } from '../../api/wallet'
import { getNonprofit, saveVolunteer, addActivityPay } from '../../api/nonprofit'
import { useSession } from '../../components/session'
import type { EwaQuote, Donation } from '../../types/draft/phase3'
import { date, rupiah } from '../../format'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Failure } from '../../components/ui'
export function WalletPage() {
  const me = useSession(),
    id = me.employee_id ?? ''
  const q = useQuery({ queryKey: ['wallet', id], queryFn: () => getWallet(id), enabled: !!id })
  const [quote, setQuote] = useState<EwaQuote>()
  const [confirm, setConfirm] = useState(false)
  const client = useQueryClient()
  const send = useMutation({
    mutationFn: (offer: EwaQuote) => confirmEwa(id, offer.id),
    onSuccess: async () => {
      setConfirm(false)
      setQuote(undefined)
      await client.invalidateQueries({ queryKey: ['wallet', id] })
    },
    onError: () => setConfirm(false),
  })
  return (
    <>
      <Heading title="Dompet Anda" />
      {!id ? (
        <Missing text="Profil karyawan belum terhubung" />
      ) : (
        <Data query={q}>
          {(data) => (
            <>
              <section className="panel section">
                <h2>Upah tersedia (EWA)</h2>
                <strong className="big-money">{rupiah(data.wallet.ewa_available)}</strong>
                <p>Batas pencairan {data.wallet.ewa_limit_pct}%</p>
              </section>
              <Form
                title="Ajukan EWA"
                inputs={[{ key: 'amount', label: 'Nominal pencairan (Rp)', type: 'number', min: 1 }]}
                label="Lihat biaya"
                submit={async (f) => {
                  setQuote(undefined)
                  send.reset()
                  setQuote(await quoteEwa(id, Number(value(f, 'amount'))))
                }}
              />
              {quote && (
                <section className="panel section">
                  <h2>Rincian sebelum konfirmasi</h2>
                  <p>Nominal {rupiah(quote.amount)}</p>
                  <p>Biaya dari API {rupiah(quote.fee)}</p>
                  <button onClick={() => setConfirm(true)}>Konfirmasi pengajuan EWA</button>
                  <button onClick={() => setQuote(undefined)}>Batalkan</button>
                  <ConfirmDialog
                    open={confirm}
                    title="Kirim pengajuan EWA?"
                    description={'Nominal ' + rupiah(quote.amount) + ' dengan biaya ' + rupiah(quote.fee)}
                    busy={send.isPending}
                    onCancel={() => setConfirm(false)}
                    onConfirm={() => {
                      if (!send.isPending) send.mutate(quote)
                    }}
                  />
                </section>
              )}
              {send.error && <Failure error={send.error} />}
              <section className="panel section">
                <h2>Riwayat EWA</h2>
                <Table
                  headings={['Nominal', 'Biaya', 'Status']}
                  numeric={[0, 1]}
                  rows={data.requests.map((r) => ({
                    id: r.id,
                    cells: [rupiah(r.amount), rupiah(r.fee), r.status],
                  }))}
                />
              </section>
              <section className="panel section">
                <h2>Koperasi</h2>
                <dl className="summary">
                  <div>
                    <dt>Simpanan</dt>
                    <dd>{rupiah(data.wallet.coop_savings)}</dd>
                  </div>
                  <div>
                    <dt>Saldo pinjaman</dt>
                    <dd>{rupiah(data.wallet.coop_loan_balance)}</dd>
                  </div>
                </dl>
              </section>
              <Form
                title="Donasi sukarela"
                inputs={[
                  { key: 'kind', label: 'Jenis donasi', choices: ['zakat', 'infak', 'wakaf'] },
                  { key: 'partner', label: 'Lembaga mitra', choices: data.partners },
                  { key: 'amount', label: 'Nominal donasi (Rp)', type: 'number', min: 1 },
                  { key: 'frequency', label: 'Frekuensi', choices: ['Sekali', 'Rutin'], value: 'Sekali' },
                ]}
                label="Kirim donasi"
                submit={(f) =>
                  donate(id, {
                    kind: value(f, 'kind') as Donation['kind'],
                    partner_name: value(f, 'partner'),
                    amount: Number(value(f, 'amount')),
                    recurring: value(f, 'frequency') === 'Rutin',
                  })
                }
              >
                <label className="check">
                  <input type="checkbox" required />
                  Saya menyetujui donasi dan frekuensi yang dipilih.
                </label>
              </Form>
              <section className="panel section">
                <h2>Bukti setor</h2>
                <Table
                  headings={['Mitra', 'Nominal', 'Jadwal', 'Bukti']}
                  numeric={[1]}
                  rows={data.donations.map((d) => ({
                    id: d.id,
                    cells: [
                      d.partner_name,
                      rupiah(d.amount),
                      d.recurring ? 'Rutin' : 'Sekali',
                      d.receipt_url ? (
                        <a className="button" href={d.receipt_url} download>
                          Unduh bukti
                        </a>
                      ) : (
                        'Belum tersedia'
                      ),
                    ],
                  }))}
                />
              </section>
            </>
          )}
        </Data>
      )}
    </>
  )
}
export function Nonprofit() {
  const q = useQuery({ queryKey: ['nonprofit'], queryFn: getNonprofit })
  const [editing, setEditing] = useState('')
  const [tab, setTab] = useState('Relawan')
  const [period, setPeriod] = useState('')
  return (
    <>
      <Heading title="Program nirlaba" />
      <nav className="actions">
        {['Relawan', 'Honor kegiatan', 'Laporan donatur'].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      <Data query={q}>
        {(data) => {
          const v = data.volunteers.find((r) => r.id === editing)
          return (
            <>
              {tab === 'Relawan' && (
                <>
                  <Form
                    key={editing}
                    title={v ? 'Ubah relawan' : 'Tambah relawan'}
                    inputs={[
                      { key: 'name', label: 'Nama lengkap', value: v?.full_name },
                      { key: 'phone', label: 'WhatsApp', type: 'tel', value: v?.phone_wa },
                      { key: 'program', label: 'Program', value: v?.program },
                      {
                        key: 'active',
                        label: 'Status',
                        choices: ['Aktif', 'Nonaktif'],
                        value: v?.active === false ? 'Nonaktif' : 'Aktif',
                      },
                    ]}
                    submit={(f) =>
                      saveVolunteer(
                        {
                          full_name: value(f, 'name'),
                          phone_wa: value(f, 'phone'),
                          program: value(f, 'program'),
                          active: value(f, 'active') === 'Aktif',
                        },
                        v?.id,
                      )
                    }
                    after={() => setEditing('')}
                  />
                  <section className="panel section">
                    <h2>Daftar relawan</h2>
                    <Table
                      headings={['Nama', 'Program', 'Status', 'Tindakan']}
                      rows={data.volunteers.map((r) => ({
                        id: r.id,
                        cells: [
                          r.full_name,
                          r.program,
                          r.active ? 'Aktif' : 'Nonaktif',
                          <button onClick={() => setEditing(r.id)}>Ubah</button>,
                        ],
                      }))}
                    />
                  </section>
                </>
              )}
              {tab === 'Honor kegiatan' && (
                <>
                  <Form
                    title="Catat honor"
                    inputs={[
                      { key: 'name', label: 'Kegiatan' },
                      { key: 'date', label: 'Tanggal', type: 'date' },
                      {
                        key: 'person',
                        label: 'Relawan',
                        choices: data.volunteers
                          .filter((r) => r.active)
                          .map((r) => ({ value: r.id, label: r.full_name })),
                      },
                      { key: 'amount', label: 'Honor (Rp)', type: 'number', min: 1 },
                    ]}
                    submit={(f) =>
                      addActivityPay({
                        activity_name: value(f, 'name'),
                        date: value(f, 'date'),
                        person_id: value(f, 'person'),
                        amount: Number(value(f, 'amount')),
                      })
                    }
                  />
                  <section className="panel section">
                    <h2>Honor per kegiatan</h2>
                    <Table
                      headings={['Kegiatan', 'Tanggal', 'Relawan', 'Honor', 'Status']}
                      numeric={[3]}
                      rows={data.payments.map((r) => ({
                        id: r.id,
                        cells: [
                          r.activity_name,
                          date(r.date),
                          data.volunteers.find((v) => v.id === r.person_id)?.full_name,
                          rupiah(r.amount),
                          r.status,
                        ],
                      }))}
                    />
                  </section>
                </>
              )}
              {tab === 'Laporan donatur' && (
                <section className="panel section">
                  <h2>Ringkasan untuk donatur</h2>
                  <Field label="Periode">
                    <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
                  </Field>
                  <Table
                    headings={['Periode', 'Program', 'Relawan', 'Kegiatan', 'Total honor']}
                    numeric={[2, 3, 4]}
                    rows={data.reports
                      .filter((r) => !period || r.period === period)
                      .map((r) => ({
                        id: r.period + r.program,
                        cells: [r.period, r.program, r.volunteers, r.activities, rupiah(r.honor_total)],
                      }))}
                  />
                </section>
              )}
            </>
          )
        }}
      </Data>
    </>
  )
}
