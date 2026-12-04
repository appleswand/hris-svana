import { checkIn, checkOut, type PunchExtra } from './attendance'

export type Punch = ({ action: 'in'; selfie: File; lat: number; lng: number } | { action: 'out' }) & { extra?: PunchExtra }
type PendingPunch = { id: string; employeeId: string; punch: Punch; createdAt: number }
const store = 'punches'

async function transaction<T>(mode: IDBTransactionMode, action: (items: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('svana-attendance', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const operation = db.transaction(store, mode)
      const request = action(operation.objectStore(store))
      operation.oncomplete = () => resolve(request.result)
      operation.onabort = () => reject(operation.error)
    })
  } finally {
    db.close()
  }
}

export async function pendingPunches(employeeId: string) {
  return (await transaction('readonly', (items) => items.getAll()) as PendingPunch[])
    .filter((item) => item.employeeId === employeeId)
    .sort((a, b) => a.createdAt - b.createdAt)
}

export async function deletePunch(id: string) {
  await transaction('readwrite', (items) => items.delete(id))
}

export async function dispatchPunch(employeeId: string, punch: Punch, id: string = crypto.randomUUID()) {
  return punch.action === 'out' ? checkOut(employeeId, id, punch.extra) : checkIn(employeeId, punch.selfie, punch.lat, punch.lng, id, punch.extra)
}

export async function queuePunch(employeeId: string, punch: Punch, id: string) {
  await transaction('readwrite', (items) => items.put({ id, employeeId, punch, createdAt: Date.now() } satisfies PendingPunch))
}

export async function flushPunches(employeeId: string) {
  async function flush() {
    for (const item of await pendingPunches(employeeId)) {
      if (!navigator.onLine) break
      await dispatchPunch(employeeId, item.punch, item.id)
      await deletePunch(item.id)
    }
  }
  if (navigator.locks) await navigator.locks.request(`svana-punches-${employeeId}`, flush)
  else await flush()
}
