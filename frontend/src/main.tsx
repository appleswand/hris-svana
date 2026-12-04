import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/plus-jakarta-sans'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import { App } from './App'

document.documentElement.dataset.theme = localStorage.getItem('svana_theme') ?? 'terang'
const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 20_000, networkMode: 'always' } } })
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={client}><App /></QueryClientProvider></StrictMode>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
}
