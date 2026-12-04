import { translate } from '../i18n'
import { useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import type { Employee, ScheduleEntry, Shift } from '../types'
import { Field } from '../components/ui'

export function ScheduleGrid({ people, shifts, entries, from, editable, busy, onSave }: {
  people: Employee[]; shifts: Shift[]; entries: ScheduleEntry[]; from: string;
  editable: boolean; busy: boolean; onSave: (value: ScheduleEntry) => void;
}) {
  const [selected, setSelected] = useState('')
  const days = Array.from({ length: 7 }, (_, i) => addDays(parseISO(from), i))
  const assign = (employee_id: string, date: string, shift: string) => {
    if ((shift !== 'off' && !shifts.some((item) => item.id === shift)) || !editable || busy) return
    onSave({ employee_id, date, is_off: shift === 'off', shift_id: shift === 'off' ? null : shift })
  }
  return <div className="stack">
    {editable && <><p>{translate("Pilih atau seret sif ke sel karyawan. Anda juga dapat memilih Libur.")}</p><div className="actions">
      {[...shifts.map((shift) => ({ id: shift.id, name: shift.name })), { id: 'off', name: 'Libur' }].map((shift) =>
        <button key={shift.id} draggable disabled={busy} aria-pressed={selected === shift.id} onDragStart={(e) => e.dataTransfer.setData('text/svana-shift', shift.id)} onClick={() => setSelected(shift.id)}>{shift.name}</button>)}
    </div></>}
    <div className="table-wrap" role="region" tabIndex={0} aria-label={translate("Grid jadwal mingguan")}><table className="schedule-grid">
      <thead><tr><th scope="col">{translate("Karyawan")}</th>{days.map((day) => <th key={day.toISOString()} scope="col">{format(day, 'EEE, d MMM', { locale: id })}</th>)}</tr></thead>
      <tbody>{people.map((person) => <tr key={person.id}><th scope="row">{person.full_name}</th>{days.map((day) => {
        const date = format(day, 'yyyy-MM-dd')
        const entry = entries.find((item) => item.employee_id === person.id && item.date === date)
        const label = entry?.is_off ? 'Libur' : shifts.find((item) => item.id === entry?.shift_id)?.name ?? 'Kosong'
        return <td key={date} onDragOver={editable ? (e) => e.preventDefault() : undefined} onDrop={editable ? (e) => {
          e.preventDefault()
          assign(person.id, date, e.dataTransfer.getData('text/svana-shift'))
        } : undefined}>{editable ? <button aria-label={`${person.full_name}, ${date}: ${label}`} disabled={!selected || busy} onClick={() => assign(person.id, date, selected)}>{label}</button> : label}</td>
      })}</tr>)}</tbody>
    </table></div>
    {editable && <Field label={translate("Sif aktif")}><select value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">{translate("Pilih sif")}</option>
      {shifts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}<option value="off">{translate("Libur")}</option>
    </select></Field>}
  </div>
}
