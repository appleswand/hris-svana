import { useQuery } from '@tanstack/react-query'
import { getTeamOverview } from '../../api/team'
import { useSession } from '../../components/session'
import { Data, Heading, Badge, Table } from '../../components/ui'
import { date, localToday, time } from '../../format'
import { Inbox } from './Approvals'

export function Team() {
  const me=useSession()
  const query=useQuery({queryKey:['fase2','team-overview',me.employee_id],queryFn:()=>getTeamOverview(me.employee_id ?? '',localToday())})
  return <><Heading title="Tim Anda"/><Data query={query}>{data=><>
    <section className="panel section"><h2>Kehadiran hari ini</h2><Table headings={['Karyawan','Masuk','Status']} rows={data.attendance.map(r=>({id:r.id,cells:[r.name,time(r.check_in_at),<Badge value={r.status}/>]}))}/></section>
    <section className="panel section"><h2>Kalender cuti tim</h2><Table headings={['Karyawan','Mulai','Selesai']} rows={data.leave.map(r=>({id:r.id,cells:[r.name,date(r.start_date),date(r.end_date)]}))}/></section>
  </>}</Data><h2>Persetujuan tim</h2><Inbox embedded/></>
}
