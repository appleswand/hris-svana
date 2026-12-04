import { translate } from '../i18n'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getAttendanceTrend } from '../api/dashboard'
import { Data, Empty } from './ui'

export default function AttendanceChart() {
  const query = useQuery({ queryKey: ['attendance-trend'], queryFn: getAttendanceTrend })
  return <section className="panel section"><div className="section-head"><div><h2>{translate("Tren kehadiran")}</h2><p>{translate("Jumlah hadir selama 30 hari terakhir")}</p></div></div>
    <Data query={query}>{(data) => data.length ? <div className="chart" aria-label={translate("Grafik batang jumlah kehadiran")}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, left: -15, right: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(8)} tick={{ fill: 'var(--muted)', fontSize: 11 }} minTickGap={22} />
          <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
          <Tooltip contentStyle={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--text)' }} />
          <Bar dataKey="present" name="Hadir" fill="var(--brand)" radius={[4,4,0,0]} />
        </BarChart>
      </ResponsiveContainer>
    </div> : <Empty title={translate("Belum ada data kehadiran")} />}</Data>
  </section>
}
