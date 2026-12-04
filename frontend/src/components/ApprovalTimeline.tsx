import { translate } from '../i18n'
import { Badge } from './ui'
import type { ApprovalStep } from '../types/draft'

export const approvers: Record<ApprovalStep['approver_kind'], string> = {
  atasan_langsung: 'Atasan langsung',
  jabatan: 'Jabatan',
  orang: 'Karyawan tertentu',
  admin_hr: 'Admin HR',
}
interface TaskState {
  id: string
  step_order: number
  status: string
}
export function ApprovalTimeline({
  steps,
  tasks = [],
  names,
}: {
  steps?: ApprovalStep[]
  tasks?: TaskState[]
  names?: Record<string, string>
}) {
  return (
    <ol className="approval-line" aria-label={translate("Tahapan persetujuan")}>
      {steps
        ? steps.map((step) => (
            <li key={step.order}>
              <strong>
                {step.order}. {approvers[step.approver_kind]}
              </strong>
              {names?.[step.approver_ref ?? step.approver_kind] && (
                <span>{names[step.approver_ref ?? step.approver_kind]}</span>
              )}
              {step.condition && (
                <small> {translate("Jika")} {step.condition.field} {step.condition.op}{' '}
                  {step.condition.value.toLocaleString('id-ID')}
                </small>
              )}
            </li>
          ))
        : tasks.map((task) => (
            <li key={task.id}>
              <strong>{translate("Langkah")} {task.step_order}</strong>
              <Badge value={task.status} />
            </li>
          ))}
    </ol>
  )
}
