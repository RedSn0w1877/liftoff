import { useSyncExternalStore } from 'react'

export type Page = 'office' | 'crew' | 'chat' | 'work' | 'blackbox' | 'earnings' | 'moderation' | 'settings'
const PAGES: Page[] = ['office', 'crew', 'chat', 'work', 'blackbox', 'earnings', 'moderation', 'settings']

function subscribe(l: () => void) {
  window.addEventListener('hashchange', l)
  return () => window.removeEventListener('hashchange', l)
}

/** Hash links, because GitHub Pages can't handle normal app links on refresh. */
export function useRoute(): { page: Page; arg: string | null } {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const [first, ...rest] = hash.replace(/^#\/?/, '').split('/')
  const page = PAGES.find((p) => p === first) ?? 'office'
  let arg: string | null = null
  try {
    arg = rest.length ? decodeURIComponent(rest.join('/')) || null : null
  } catch {
    arg = null
  }
  return { page, arg }
}

export const href = (page: Page, arg?: string) => `#/${page}${arg ? `/${encodeURIComponent(arg)}` : ''}`

export function go(page: Page, arg?: string) {
  window.location.hash = href(page, arg)
}
