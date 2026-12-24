import type { LogEvent, Person, Report, Task, Thread, EventKind } from './types'

/** Small repeatable random generator, so demo charts look the same on every reload. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const DAY = 86_400_000

export function startOfDay(t: number) {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export interface Day {
  at: number
  users: number
  signups: number
  active: number
  starter: number
  team: number
  studio: number
  refunds: number
}

export const PLANS = [
  { key: 'starter', label: 'Starter', color: 'var(--series-1)' },
  { key: 'team', label: 'Team', color: 'var(--series-2)' },
  { key: 'studio', label: 'Studio', color: 'var(--series-3)' },
] as const

/** Demo history: one row per day, oldest first, ending today. */
export function buildDays(count = 180, now = Date.now()): Day[] {
  const today = startOfDay(now)
  const r = rng(4417)
  let users = 5210
  const out: Day[] = []
  for (let i = count - 1; i >= 0; i--) {
    // Step on calendar days so clock changes never skip or repeat a date.
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const at = d.getTime()
    const weekend = d.getDay() === 0 || d.getDay() === 6
    const p = (count - i) / count
    const launch = i > 40 && i < 47 ? 1.9 : 1
    const signups = Math.round((26 + p * 34 + r() * 18) * (weekend ? 0.62 : 1) * launch)
    users += signups - Math.round(signups * (0.18 + r() * 0.1))
    const wob = () => 0.86 + r() * 0.28
    const dip = weekend ? 0.7 : 1
    out.push({
      at,
      users,
      signups,
      active: Math.round(users * (weekend ? 0.27 : 0.38) * wob()),
      starter: Math.round((190 + p * 130) * wob() * dip),
      team: Math.round((310 + p * 390) * wob() * dip * (launch > 1 ? 1.3 : 1)),
      studio: Math.round((120 + p * 300) * wob() * dip),
      refunds: r() > 0.72 ? Math.round(20 + r() * 90) : 0,
    })
  }
  return out
}

export const seedPeople = (now: number): Person[] => [
  {
    id: 'juno',
    name: 'Juno Park',
    role: 'Lead engineer',
    team: 'Build',
    brief: 'Ships small and often. Hates big rewrites. Explains code with plain examples.',
    traits: ['blunt', 'calm in a crisis', 'loves deleting code'],
    notes: '',
    face: 11,
    model: 'claude-opus-5-6',
    effort: 'medium',
    status: 'busy',
    joinedAt: now - 171 * DAY,
  },
  {
    id: 'theo',
    name: 'Theo Marsh',
    role: 'Product designer',
    team: 'Design',
    brief: 'Cares about spacing way too much. Always asks who the screen is for.',
    traits: ['picky', 'kind', 'sketches first'],
    notes: '',
    face: 29,
    model: 'claude-opus-5-6',
    effort: 'medium',
    status: 'free',
    joinedAt: now - 164 * DAY,
  },
  {
    id: 'imani',
    name: 'Imani Cole',
    role: 'Growth lead',
    team: 'Growth',
    brief: 'Thinks in tiny experiments. Wants one number per idea, not ten.',
    traits: ['curious', 'fast', 'bad puns'],
    notes: '',
    face: 42,
    model: 'claude-opus-5-6',
    effort: 'medium',
    status: 'free',
    joinedAt: now - 120 * DAY,
  },
  {
    id: 'sol',
    name: 'Sol Reyes',
    role: 'Customer support',
    team: 'Support',
    brief: 'Turns angry emails into happy ones. Spots the bug behind the complaint.',
    traits: ['patient', 'funny', 'remembers everyone'],
    notes: '',
    face: 63,
    model: 'claude-opus-5-6',
    effort: 'low',
    status: 'busy',
    joinedAt: now - 98 * DAY,
  },
  {
    id: 'wren',
    name: 'Wren Adler',
    role: 'Trust and safety',
    team: 'Safety',
    brief: 'Reads reports with a cool head. Gives people the benefit of the doubt once.',
    traits: ['fair', 'dry humor', 'writes things down'],
    notes: '',
    face: 87,
    model: 'claude-opus-5-6',
    effort: 'medium',
    status: 'away',
    joinedAt: now - 61 * DAY,
  },
]

export const seedThreads = (people: Person[]): Thread[] => [
  { id: 'room:all', title: 'Everyone', members: people.map((p) => p.id), kind: 'room' },
  ...people.map((p) => ({ id: `dm:${p.id}`, title: p.name, members: [p.id], kind: 'dm' as const })),
]

export const seedTasks = (now: number): Task[] => [
  { id: 't1', title: 'Cut the signup form to two fields', assignee: 'theo', status: 'doing', createdBy: 'you', at: now - 2 * DAY },
  { id: 't2', title: 'Fix the slow invoice export', assignee: 'juno', status: 'doing', createdBy: 'sol', at: now - 1.4 * DAY },
  { id: 't3', title: 'Try a yearly plan with two months free', assignee: 'imani', status: 'todo', createdBy: 'imani', at: now - DAY },
  { id: 't4', title: 'Write a help page for team invites', assignee: 'sol', status: 'todo', createdBy: 'you', at: now - 0.8 * DAY },
  { id: 't5', title: 'Rewrite the spam rules in plain words', assignee: 'wren', status: 'done', createdBy: 'wren', at: now - 3 * DAY },
  { id: 't6', title: 'Pick a name for the mobile app', assignee: null, status: 'todo', createdBy: 'you', at: now - 0.3 * DAY },
]

export const seedReports = (now: number): Report[] => [
  { id: 'r1', author: 'kestrel_99', where: 'Community forum', reason: 'Spam', text: 'CHEAP followers, 10k for $5, link in my profile, first 50 people only!!', at: now - 22 * 60_000, status: 'open', demo: true },
  { id: 'r2', author: 'marlo.dev', where: 'Support chat', reason: 'Rude', text: 'This is the third time your export broke. Do you people even test anything?', at: now - 71 * 60_000, status: 'open', demo: true },
  { id: 'r3', author: 'tinapple', where: 'Template reviews', reason: 'Fake review', text: 'Best template ever. Best template ever. Best template ever. Buy it now.', at: now - 3.2 * 3_600_000, status: 'open', demo: true },
  { id: 'r4', author: 'old_harbor', where: 'Community forum', reason: 'Private info', text: 'If support ignores you, just message the owner. I can post their home address if anyone wants it.', at: now - 5.6 * 3_600_000, status: 'open', demo: true },
  { id: 'r5', author: 'fennimore', where: 'Community forum', reason: 'Off topic', text: 'Anyone else here into model trains? I built a whole station this weekend.', at: now - 9 * 3_600_000, status: 'kept', demo: true },
]

const CUSTOMERS = ['Northpine', 'Oddfield', 'Kite & Co', 'Marrow Labs', 'Tidewater', 'Little Atlas', 'Penny Row', 'Halfmoon', 'Brackish', 'Copperline']

const DEMO_LINES: { kind: EventKind; text: string }[] = [
  { kind: 'users', text: 'signed up from the pricing page' },
  { kind: 'users', text: 'invited 3 teammates' },
  { kind: 'users', text: 'finished the setup steps' },
  { kind: 'users', text: 'logged in from a new device' },
  { kind: 'money', text: 'paid $49 for the Team plan' },
  { kind: 'money', text: 'moved from Starter to Team' },
  { kind: 'money', text: 'paid $129 for the Studio plan' },
  { kind: 'safety', text: 'reported a forum post' },
  { kind: 'work', text: 'exported 212 invoices' },
  { kind: 'work', text: 'published a new template' },
]

let demoCount = 0
export function demoEvent(at: number, r: () => number = Math.random): LogEvent {
  const line = DEMO_LINES[Math.floor(r() * DEMO_LINES.length)]
  return {
    id: `demo-${at}-${demoCount++}`,
    at,
    actor: CUSTOMERS[Math.floor(r() * CUSTOMERS.length)],
    kind: line.kind,
    text: line.text,
    demo: true,
  }
}

/** Newest first. */
export function seedLog(now: number): LogEvent[] {
  const r = rng(902)
  const out: LogEvent[] = []
  let at = now
  for (let i = 0; i < 60; i++) {
    at -= (2 + r() * 24) * 60_000
    out.push(demoEvent(at, r))
  }
  return out
}
