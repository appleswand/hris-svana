import { assistantReminders } from '../mocks/phase3'
import { notifications } from '../mocks/data'
import { endpoint, list } from './client'

const inbox = () => [
  ...(assistantReminders.get(localStorage.getItem('hris_token') ?? '') ?? []),
  ...notifications,
]
export const getNotifications = () => endpoint('/notifications', () => list(inbox()))
export const readNotification = (id: string) =>
  endpoint(
    `/notifications/${id}/read`,
    () => {
      const item = inbox().find((entry) => entry.id === id)
      if (item) item.read = true
    },
    'POST',
  )
