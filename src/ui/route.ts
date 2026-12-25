import { useSyncExternalStore } from 'react'
export interface Route { page: string; id: string | null; view: string }
let last: string | null = null
let route: Route = { page: 'home', id: null, view: '' }
function read(): Route {
  if (location.hash !== last) {
    last = location.hash
    const s = last.replace(/^#\/?/, '').split('?')[0].split('/').map((x) => { try { return decodeURIComponent(x) } catch { return '' } })
    route = s[0] === 'p' && s[1] ? { page: 'project', id: s[1], view: s[2] || 'stage' } : s[0] === 'share' && s[1] ? { page: 'share', id: s[1], view: '' } : { page: s[0] || 'home', id: null, view: '' }
  }
  return route
}
export const useRoute = () => useSyncExternalStore((f) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, read)
export const go = (to: string) => { location.hash = to }
export const link = (id: string, view: string) => `#/p/${id}/${view}`
