import { useSyncExternalStore } from 'react'
import type { EventKind, LogEvent, Message, Person, Report, ReportStatus, Settings, State, Status, Task, TaskStatus, Usage } from './types'
import { buildDays, demoEvent, seedLog, seedPeople, seedReports, seedTasks, seedThreads, startOfDay } from './seed'

const KEY = 'liftoff:v1'
const MAX_REAL_LOG = 3000
const MAX_DEMO_LOG = 150
const MAX_MESSAGES = 2000

export const uid = () => crypto.randomUUID()

/** Demo history, shared by every chart. */
export const DAYS = buildDays()

const planTotal = (d: { starter: number; team: number; studio: number }) => d.starter + d.team + d.studio

/** What today has "earned" up to this moment. Climbs smoothly and lands on the day's total at midnight. */
const earnedBy = (now: number) => Math.round((planTotal(DAYS[DAYS.length - 1]) * (now - startOfDay(now))) / 86_400_000)

/** DAYS holds a whole day for today. This is today with only what's come in so far, same plan mix. */
export function todaySoFar(soFar: number) {
  const d = DAYS[DAYS.length - 1]
  const scale = soFar / (planTotal(d) || 1)
  const starter = Math.round(d.starter * scale)
  const team = Math.round(d.team * scale)
  return { at: d.at, starter, team, studio: Math.max(0, soFar - starter - team) }
}

/** Newest first in, newest first out. Demo rows have their own small limit so they never push out real history. */
function trimLog(log: LogEvent[]) {
  let real = 0
  let demo = 0
  return log.filter((e) => (e.demo ? ++demo <= MAX_DEMO_LOG : ++real <= MAX_REAL_LOG))
}

function fresh(): State {
  const now = Date.now()
  const people = seedPeople(now)
  const today = DAYS[DAYS.length - 1]
  return {
    people,
    threads: seedThreads(people),
    messages: [],
    log: seedLog(now),
    tasks: seedTasks(now),
    reports: seedReports(now),
    usage: [],
    settings: { theme: 'system', serverUrl: import.meta.env.VITE_SERVER_URL ?? '', passcode: '', demoActivity: true },
    live: {
      users: today.users,
      online: Math.round(today.active * 0.14),
      revenueToday: earnedBy(now),
    },
  }
}

/** Saved data on top of `base`. Demo rows and live numbers are never saved, so those come from `base`. */
function merge(raw: string | null, base: State): State {
  if (!raw) return base
  try {
    const saved = JSON.parse(raw) as Partial<State>
    const real = (saved.log ?? []).filter((e) => !e.demo)
    return {
      ...base,
      ...saved,
      log: trimLog([...real, ...base.log.filter((e) => e.demo)].sort((a, b) => b.at - a.at)),
      // A blank saved link shouldn't hide the one built into the site.
      settings: { ...base.settings, ...saved.settings, serverUrl: saved.settings?.serverUrl || base.settings.serverUrl },
      live: base.live,
    }
  } catch {
    return base
  }
}

function load(): State {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    // Storage is blocked. Start fresh.
  }
  const s = merge(raw, fresh())
  // A reply that was mid-stream when the tab closed will never finish.
  const cut = 'This reply got cut off when the page closed.'
  return { ...s, messages: s.messages.map((m) => (m.streaming ? { ...m, streaming: false, error: m.error ?? cut } : m)) }
}

/** Replies in progress, by message id. */
export const running = new Map<string, { person: string; stop: AbortController }>()

/** People who are answering right now, and the status to put back when they're done. */
const replying = new Map<string, { count: number; rest: Status }>()

let state: State = load()
const listeners = new Set<() => void>()
let saveTimer: number | undefined

function save() {
  saveTimer = undefined
  const { live: _live, ...rest } = state
  try {
    const people = rest.people.map((p) => ({ ...p, status: replying.get(p.id)?.rest ?? p.status }))
    localStorage.setItem(KEY, JSON.stringify({ ...rest, people, log: rest.log.filter((e) => !e.demo) }))
  } catch {
    // Storage is full or blocked. The app still works, it just won't remember.
  }
}

export function getState() {
  return state
}

/** `quiet` is for demo changes that never get saved. */
export function setState(patch: Partial<State> | ((s: State) => Partial<State>), quiet = false) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
  listeners.forEach((l) => l())
  if (!quiet && saveTimer === undefined) saveTimer = window.setTimeout(save, 250)
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Pick a slice that already lives in state. Don't build new objects or arrays in `pick`. */
export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state))
}

// Another tab saved something. Take it, unless a reply is coming in here.
window.addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue && running.size === 0) setState(merge(e.newValue, state), true)
})

window.addEventListener('pagehide', () => {
  if (saveTimer !== undefined) {
    clearTimeout(saveTimer)
    save()
  }
})

/* ---------- blackbox ---------- */

export function record(actor: string, kind: EventKind, text: string, detail?: string) {
  const e: LogEvent = { id: uid(), at: Date.now(), actor, kind, text, detail, demo: false }
  setState((s) => ({ log: trimLog([e, ...s.log]) }))
}

/* ---------- people ---------- */

export function personName(id: string) {
  if (id === 'you') return 'You'
  if (id === 'system') return 'Liftoff'
  return state.people.find((p) => p.id === id)?.name ?? id
}

export function addPerson(p: Omit<Person, 'id' | 'joinedAt' | 'status'>): Person {
  const person: Person = { ...p, id: uid().slice(0, 8), joinedAt: Date.now(), status: 'free' }
  setState((s) => ({
    people: [...s.people, person],
    threads: [
      ...s.threads.map((t) => (t.id === 'room:all' ? { ...t, members: [...t.members, person.id] } : t)),
      { id: `dm:${person.id}`, title: person.name, members: [person.id], kind: 'dm' as const },
    ],
  }))
  record('you', 'crew', `summoned ${person.name}`, person.role)
  return person
}

/** Shows someone as working while they answer. Handles two answers at once. */
export function startReplying(id: string) {
  const now = replying.get(id)
  if (now) {
    now.count++
    return
  }
  const status = state.people.find((p) => p.id === id)?.status ?? 'free'
  replying.set(id, { count: 1, rest: status === 'away' ? 'free' : status })
  setState((s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, status: 'busy' } : p)) }))
}

export function endReplying(id: string) {
  const now = replying.get(id)
  if (!now || --now.count > 0) return
  replying.delete(id)
  setState((s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, status: now.rest } : p)) }))
}

export function updatePerson(id: string, changes: Partial<Omit<Person, 'id'>>) {
  const patch = { ...changes }
  const now = replying.get(id)
  if (now && patch.status) {
    // They're mid-answer, so your pick kicks in when they finish.
    now.rest = patch.status
    delete patch.status
  }
  setState((s) => ({
    people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    threads: patch.name ? s.threads.map((t) => (t.id === `dm:${id}` ? { ...t, title: patch.name! } : t)) : s.threads,
  }))
}

export function removePerson(id: string) {
  const name = personName(id)
  running.forEach((r) => r.person === id && r.stop.abort())
  replying.delete(id)
  setState((s) => ({
    people: s.people.filter((p) => p.id !== id),
    threads: s.threads.filter((t) => t.id !== `dm:${id}`).map((t) => ({ ...t, members: t.members.filter((m) => m !== id) })),
    messages: s.messages.filter((m) => m.threadId !== `dm:${id}`).map((m) => (m.from === id ? { ...m, from: name } : m)),
    tasks: s.tasks.map((t) => (t.assignee === id ? { ...t, assignee: null } : t)),
    log: s.log.map((e) => (e.actor === id ? { ...e, actor: name } : e)),
  }))
  record('you', 'crew', `let ${name} go`)
}

/* ---------- messages ---------- */

export function addMessage(m: Omit<Message, 'id' | 'at'>): Message {
  const msg: Message = { ...m, id: uid(), at: Date.now() }
  setState((s) => ({ messages: [...s.messages, msg].slice(-MAX_MESSAGES) }))
  return msg
}

export function patchMessage(id: string, patch: Partial<Message>) {
  setState((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }))
}

export function removeMessage(id: string) {
  setState((s) => ({ messages: s.messages.filter((m) => m.id !== id) }))
}

export function clearThread(threadId: string) {
  setState((s) => ({ messages: s.messages.filter((m) => m.threadId !== threadId) }))
}

/* ---------- work ---------- */

export function addTask(title: string, assignee: string | null, by = 'you'): Task {
  const task: Task = { id: uid().slice(0, 8), title, assignee, status: 'todo', createdBy: by, at: Date.now() }
  setState((s) => ({ tasks: [task, ...s.tasks] }))
  record(by, 'work', `added a task: ${title}`, assignee ? `For ${personName(assignee)}` : undefined)
  return task
}

const STATUS_WORDS: Record<TaskStatus, string> = { todo: 'to do', doing: 'in progress', done: 'done' }

export function moveTask(id: string, status: TaskStatus, by = 'you') {
  const task = state.tasks.find((t) => t.id === id)
  if (!task || task.status === status) return
  setState((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, status } : t)) }))
  record(by, 'work', `moved "${task.title}" to ${STATUS_WORDS[status]}`)
}

export function assignTask(id: string, assignee: string | null) {
  const task = state.tasks.find((t) => t.id === id)
  if (!task || task.assignee === assignee) return
  setState((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, assignee } : t)) }))
  record('you', 'work', assignee ? `gave "${task.title}" to ${personName(assignee)}` : `unassigned "${task.title}"`)
}

export function removeTask(id: string) {
  const task = state.tasks.find((t) => t.id === id)
  if (!task) return
  setState((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }))
  record('you', 'work', `deleted the task "${task.title}"`)
}

/* ---------- moderation ---------- */

const CALL_WORDS: Record<ReportStatus, string> = { open: 'reopened', kept: 'kept', removed: 'removed', warned: 'sent a warning for' }

export function decideReport(id: string, status: ReportStatus) {
  const report = state.reports.find((r) => r.id === id)
  if (!report) return
  setState((s) => ({ reports: s.reports.map((r) => (r.id === id ? { ...r, status } : r)) }))
  record('you', 'safety', `${CALL_WORDS[status]} a post by ${report.author}`, report.text)
}

export function setOpinion(id: string, opinion: Report['opinion']) {
  setState((s) => ({ reports: s.reports.map((r) => (r.id === id ? { ...r, opinion } : r)) }))
}

/* ---------- money + settings ---------- */

export function addUsage(u: Usage) {
  setState((s) => ({ usage: [...s.usage, u].slice(-5000) }))
}

export function updateSettings(patch: Partial<Settings>) {
  setState((s) => ({ settings: { ...s.settings, ...patch } }))
}

export function resetEverything() {
  const { settings } = state
  running.forEach((r) => r.stop.abort('reset'))
  replying.clear()
  setState({ ...fresh(), settings })
}

/* ---------- demo heartbeat ---------- */

/** Nudges the demo numbers and drops a demo event now and then. Returns a stop function. */
export function startHeartbeat() {
  const timer = window.setInterval(() => {
    const now = Date.now()
    if (startOfDay(now) !== DAYS[DAYS.length - 1].at) {
      // It's a new day. Reload for fresh charts, but never while you're in the middle of something.
      const typing = document.activeElement?.matches('input, textarea, select')
      if (!typing && !running.size && !document.querySelector('dialog[open]')) window.location.reload()
      return
    }
    if (document.hidden || !state.settings.demoActivity) return
    setState((s) => {
      const e = Math.random() < 0.35 ? demoEvent(now) : null
      const joined = e?.text.startsWith('signed up') ? 1 : 0
      const drift = Math.round((Math.random() - 0.5) * 9)
      return {
        live: {
          users: s.live.users + joined,
          online: Math.max(40, s.live.online + drift),
          revenueToday: earnedBy(now),
        },
        log: e ? trimLog([e, ...s.log]) : s.log,
      }
    }, true)
  }, 3500)
  return () => clearInterval(timer)
}
