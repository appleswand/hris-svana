import { translate } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import type { WorkLocation } from '../types'

export interface MapPoint { lat: number; lng: number; name: string }

export function AttendanceMap({ points, office }: { points: MapPoint[]; office?: WorkLocation }) {
  const element = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let disposed = false
    let remove = () => {}
    void import('leaflet').then((L) => {
      if (disposed || !element.current || !points.length) return
      const map = L.map(element.current, { scrollWheelZoom: false })
      remove = () => map.remove()
      const locations: [number, number][] = points.map((item) => [item.lat, item.lng])
      if (office) {
        const area = L.circle([office.lat, office.lng], { radius: office.radius_m }).addTo(map)
        const southwest = area.getBounds().getSouthWest()
        const northeast = area.getBounds().getNorthEast()
        locations.push([southwest.lat, southwest.lng], [northeast.lat, northeast.lng])
      }
      if (locations.length === 1) map.setView(locations[0], 15)
      else map.fitBounds(locations, { padding: [22, 22], maxZoom: 16 })
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map)
      tiles.on('tileerror', () => { if (!disposed) setFailed(true) })
      for (const point of points) {
        const name = document.createElement('span')
        name.textContent = point.name
        L.circleMarker([point.lat, point.lng], { radius: 5 }).bindTooltip(name).addTo(map)
      }
    }).catch(() => { if (!disposed) setFailed(true) })
    return () => { disposed = true; remove() }
  }, [office, points])
  return <><div ref={element} className="map attendance-map" aria-label={translate("Peta titik kehadiran")} />
    {failed && <p role="status">{translate("Peta dasar tidak tersedia.")}</p>}
  </>
}
