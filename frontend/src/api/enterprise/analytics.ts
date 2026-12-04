import { collectPages, endpoint, params } from '../client'
import * as db from '../../mocks/enterprise'
import type { Simulation } from '../../types/draft/enterprise'

export const getEntities = () => collectPages('/entities', () => db.entities)
export const summary = (scope: string) =>
  endpoint('/consolidated-summary' + params({ entity_id: scope }), () => ({
    entities: db.entities
      .filter((e) => scope === 'all' || scope === e.id)
      .map((e) => ({ entity_id: e.id, ...db.metrics[e.id] })),
    totals: db.metrics[scope],
  }))
export const risk = (scope: string) =>
  collectPages(
    '/analytics/attrition',
    () =>
      scope === 'all'
        ? Object.values(db.risks).flat()
        : (db.risks[scope] ?? []),
    { entity_id: scope },
  )
export const simulations = (scope: string) =>
  collectPages(
    '/simulations',
    () => db.simulations.filter((s) => s.inputs.some((i) => i.scope === scope)),
    { entity_id: scope },
  )
export const runSimulation = (name: string, inputs: Simulation['inputs']) =>
  endpoint('/simulations/preview', () => db.simulate(name, inputs), 'POST', {
    name,
    inputs,
  })
export const saveSimulation = (s: Simulation) =>
  endpoint(
    '/simulations',
    () => {
      if (!db.simulations.some((x) => x.id === s.id)) db.simulations.push(s)
      return s
    },
    'POST',
    { preview_id: s.id },
  )
