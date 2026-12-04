import { notifications } from '../mocks/data'
import { endpoint, list } from './client'

export const getNotifications = () => endpoint('/notifications', () => list(notifications))
export const readNotification = (id: string) => endpoint(`/notifications/${id}/read`, () => {
  const item = notifications.find((entry) => entry.id === id)
  if (item) item.read = true
}, 'POST')
