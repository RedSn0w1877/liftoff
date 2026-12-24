import { rng } from '../lib/seed'
import type { Status } from '../lib/types'

const BACK = ['#f2b8a0', '#a9cfe8', '#f3d27a', '#b5d8b4', '#e5b6cf', '#c9c3ea', '#9fd3cb', '#eec39a']
const SKIN = ['#f6d3bd', '#e8b592', '#cf9166', '#a86a43', '#7b4a2e', '#55321f']
const HAIR = ['#221a17', '#4a2c1d', '#8a4b25', '#c98a3b', '#6d6f73', '#2d3550', '#a33b2a']
const SHIRT = ['#23443c', '#c4452f', '#2f4d8a', '#f0efe9', '#3b3b40', '#7c4a78', '#d98a1f']

/** Hair is drawn in two layers: one behind the head, one on top. */
const STYLES: { back?: string; front: string }[] = [
  { front: 'M19 29c-1-12 5-18 13-18s14 6 13 18c-2-6-5-9-9-10-5 3-12 3-15 4-1 2-2 4-2 6z' },
  { back: 'M17 30c0-13 6-20 15-20s15 7 15 20v17H17z', front: 'M20 30c0-9 3-13 9-14 3 5 9 7 15 8 0-8-4-14-12-14S19 17 20 30z' },
  { back: 'M32 6a7 7 0 1 0 .1 0z', front: 'M19 28c0-10 5-15 13-15s13 5 13 15c-3-7-7-9-13-9s-10 2-13 9z' },
  { back: 'M32 7c12 0 19 8 19 19s-6 16-19 16-19-5-19-16S20 7 32 7z', front: 'M20 27c1-8 5-11 12-11s11 3 12 11c-4-4-7-5-12-5s-8 1-12 5z' },
  { front: 'M20 25c-1-9 4-13 12-13s13 4 12 13l-2-4H22z' },
  { back: 'M18 28c0-12 5-18 14-18s14 6 14 18l3 12c-5 2-9 1-11-1H26c-2 2-6 3-11 1z', front: 'M20 29c1-9 5-12 12-13 7 1 11 4 12 13 1-12-4-17-12-17s-13 5-12 17z' },
  { front: 'M18 27c-2-11 6-17 15-16 9 0 14 5 12 14-3-3-5-4-8-7-5 5-12 4-16 5-1 1-2 2-3 4z' },
]

interface Props {
  seed: number
  size?: number
  status?: Status
}

export function Face({ seed, size = 40, status }: Props) {
  const r = rng(seed * 7919 + 13)
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)]
  const back = pick(BACK)
  const skin = pick(SKIN)
  const hair = pick(HAIR)
  const shirt = pick(SHIRT)
  const style = pick(STYLES)
  const glasses = r() > 0.68
  const collar = r() > 0.5
  const dark = SKIN.indexOf(skin) > 3 ? '#1b100a' : '#2a1b14'

  return (
    <span className="face" style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" fill={back} />
        {style.back && <path d={style.back} fill={hair} />}
        <path d="M8 66c0-14 9-20 24-20s24 6 24 20z" fill={shirt} />
        <path d="M27 38h10v9c0 3-2 5-5 5s-5-2-5-5z" fill={skin} />
        <path d="M27 42c3 3 7 3 10 0v3c-3 2-7 2-10 0z" fill={dark} opacity=".22" />
        {collar && <path d="M24 47l8 8 8-8 3 2-11 12-11-12z" fill="#fff" opacity=".28" />}
        <rect x="21" y="16" width="22" height="27" rx="11" fill={skin} />
        <path d={style.front} fill={hair} />
        <g fill={dark}>
          <circle cx="27.6" cy="30" r="1.5" />
          <circle cx="36.4" cy="30" r="1.5" />
        </g>
        <path d="M29 36.5c2 1.6 4 1.6 6 0" fill="none" stroke={dark} strokeWidth="1.4" strokeLinecap="round" />
        {glasses && (
          <g fill="none" stroke={dark} strokeWidth="1.2">
            <rect x="23.4" y="26.6" width="7.4" height="6.6" rx="2.6" />
            <rect x="33.2" y="26.6" width="7.4" height="6.6" rx="2.6" />
            <path d="M30.8 29.4h2.4" />
          </g>
        )}
      </svg>
      {status && <i data-status={status} />}
    </span>
  )
}

export const STATUS_TEXT: Record<Status, string> = { free: 'Free', busy: 'Working', away: 'Away' }
