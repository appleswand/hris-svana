import { translate } from '../../i18n'
import { useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import { useQuery } from '@tanstack/react-query'
import { getTeamOverview } from '../../api/team'
import { useSession } from '../../components/session'
import { Data, Heading, Badge, Field, Table } from '../../components/ui'
import { localToday, time } from '../../format'
import { Inbox } from './Approvals'

export function Team() {
  const me = useSession()
  const [start, setStart] = useState(localToday)
  const query = useQuery({
    queryKey: ['fase2', 'team-overview', me.employee_id],
    queryFn: () => getTeamOverview(me.employee_id ?? '', localToday()),
  })
  return (
    <>
      <Heading title={translate("Tim Anda")} />
      <Data query={query}>
        {(data) => (
          <>
            <section className="panel section">
              <h2>{translate("Kehadiran hari ini")}</h2>
              <Table
                headings={[translate("Karyawan"), translate("Masuk"), translate("Status")]}
                rows={data.attendance.map((r) => ({
                  id: r.id,
                  cells: [r.name, time(r.check_in_at), <Badge value={r.status} />],
                }))}
              />
            </section>
            <section className="panel section">
              <h2>{translate("Kalender cuti tim")}</h2>
              <Field label={translate("Awal minggu")}>
                <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              {start && (
                <div className="calendar">
                  {Array.from({ length: 7 }, (_, i) => addDays(parseISO(start), i)).map((day) => {
                    const key = format(day, 'yyyy-MM-dd')
                    const entries = data.leave.filter((r) => r.start_date <= key && r.end_date >= key)
                    return (
                      <div key={key}>
                        <strong>{format(day, 'EEE, d MMM', { locale: id })}</strong>
                        {entries.length ? (
                          entries.map((r) => <p key={r.id}>{r.name}</p>)
                        ) : (
                          <small>{translate("Tidak ada cuti")}</small>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </Data>
      <h2>{translate("Persetujuan tim")}</h2>
      <Inbox embedded pending />
    </>
  )
}
