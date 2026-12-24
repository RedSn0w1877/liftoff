import { useEffect, useState } from 'react'

const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export const money = (n: number) => usd0.format(n)
export const count = (n: number) => whole.format(n)

/** For AI costs, which are often under a cent. */
export function cents(n: number) {
  if (n === 0) return '$0.00'
  return n < 0.01 ? 'under 1¢' : usd2.format(n)
}

export function short(n: number) {
  if (n < 10_000) return whole.format(n)
  return n < 1_000_000 ? `${+(n / 1000).toFixed(1)}K` : `${+(n / 1_000_000).toFixed(1)}M`
}

/** "+12%", "-3%", or null when there is nothing to compare to. */
export function change(now: number, before: number): { text: string; up: boolean } | null {
  if (!before) return null
  const p = Math.round(((now - before) / before) * 100)
  return { text: `${p > 0 ? '+' : ''}${p}%`, up: p >= 0 }
}

export function ago(at: number, now = Date.now()) {
  const m = Math.floor((now - at) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  return d < 30 ? `${d}d ago` : day(at)
}

export const day = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const clockSeconds = (at: number) => new Date(at).toLocaleTimeString('en-US', { hourCycle: 'h23' })

/** Re-renders on a timer so "2m ago" stays true. */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(t)
  }, [every])
  return now
}
