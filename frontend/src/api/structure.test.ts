import { expect, it } from 'vitest'
import { createPosition, createUnit, getPayItems, getPositions, getUnits, savePayItems } from './employees'

it('menambah unit, jabatan, dan gaji tetap versi demo', async () => {
  const unit = await createUnit({ name: 'Keuangan Baru' })
  expect((await getUnits()).data.some((item) => item.id === unit.id)).toBe(true)
  const position = await createPosition({ name: 'Staf Keuangan', org_unit_id: unit.id })
  expect((await getPositions()).data.find((item) => item.id === position.id)?.org_unit_id).toBe(unit.id)
  expect((await getPayItems('x')).data).toEqual([])
  await savePayItems('x', [{ component_id: 'gaji', amount: 5000000 }, { component_id: 'tunjangan', amount: 0 }])
  expect((await getPayItems('x')).data.map((item) => item.amount)).toEqual([5000000])
})
