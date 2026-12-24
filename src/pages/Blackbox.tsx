import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent } from 'react'
import {
  CaretLeft,
  CaretRight,
  ChatCircleDots,
  Check,
  CurrencyDollar,
  DownloadSimple,
  GearSix,
  Kanban,
  MagnifyingGlass,
  Pause,
  Play,
  ShieldCheck,
  UserPlus,
  UsersThree,
  X,
  type IconProps,
} from '@phosphor-icons/react'
import { Face } from '../components/Face'
import { Empty, PageHead, Segmented } from '../components/ui'
import { clockSeconds, count, useNow } from '../lib/format'
import { startOfDay } from '../lib/seed'
import { personName, useStore } from '../lib/store'
import type { EventKind, LogEvent, Person } from '../lib/types'
import './blackbox.css'

const HOUR = 3_600_000
const PAGE_SIZE = 150

const KINDS: Record<EventKind, { label: string; icon: ComponentType<IconProps> }> = {
  crew: { label: 'Crew', icon: UsersThree },
  chat: { label: 'Chat', icon: ChatCircleDots },
  work: { label: 'Work', icon: Kanban },
  money: { label: 'Money', icon: CurrencyDollar },
  safety: { label: 'Safety', icon: ShieldCheck },
  users: { label: 'Users', icon: UserPlus },
  system: { label: 'System', icon: GearSix },
}
const KIND_OPTIONS: { value: EventKind | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  ...(Object.keys(KINDS) as EventKind[]).map((k) => ({ value: k, label: KINDS[k].label })),
]
const SOURCE_OPTIONS = [
  { value: 'all', label: 'Everything' },
  { value: 'real', label: 'Real only' },
] as const

interface Filter {
  kind: EventKind | 'all'
  source: 'all' | 'real'
  text: string
  /** Start of the picked hour. */
  hour: number | null
}
const NO_FILTER: Filter = { kind: 'all', source: 'all', text: '', hour: null }

// Some browsers write midnight as 24:00:00.
const time = (at: number) => clockSeconds(at).replace(/^24/, '00')
const events = (n: number) => `${count(n)} ${n === 1 ? 'event' : 'events'}`
const inHour = (at: number, hour: number) => at >= hour && at < hour + HOUR

function dayName(at: number) {
  const today = startOfDay(Date.now())
  const d = startOfDay(at)
  if (d === today) return 'Today'
  if (d === startOfDay(today - 1)) return 'Yesterday'
  return new Date(at).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
}
const hourName = (at: number) => `${dayName(at)}, ${time(at).slice(0, 5)} to ${time(at + HOUR).slice(0, 5)}`

/* ---------- save a copy ---------- */

/** The leading quote mark stops spreadsheets from running a cell as a formula. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`

function saveCsv(rows: LogEvent[]) {
  const lines = [
    ['Time', 'Kind', 'Who', 'What', 'Detail', 'Demo'],
    ...rows.map((e) => [new Date(e.at).toISOString(), KINDS[e.kind].label, personName(e.actor), e.text, e.detail ?? '', e.demo ? 'yes' : 'no']),
  ]
  // The first character tells Excel the file is UTF-8.
  const blob = new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const now = new Date()
  const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  a.href = url
  a.download = `liftoff-blackbox-${stamp}.csv`
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function SaveButton({ rows }: { rows: LogEvent[] }) {
  const [saved, setSaved] = useState<number | null>(null)
  useEffect(() => {
    if (saved === null) return
    const t = setTimeout(() => setSaved(null), 2500)
    return () => clearTimeout(t)
  }, [saved])
  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={!rows.length}
        onClick={() => {
          saveCsv(rows)
          setSaved(rows.length)
        }}
      >
        {saved === null ? <DownloadSimple size={17} weight="bold" /> : <Check size={17} weight="bold" />}
        {saved === null ? 'Save a copy' : `Saved ${count(saved)} ${saved === 1 ? 'row' : 'rows'}`}
      </button>
      <span className="sr" role="status">
        {saved !== null && 'Copy saved as a CSV file'}
      </span>
    </>
  )
}

/* ---------- activity strip ---------- */

function Strip({ rows, now, hour, onPick }: { rows: LogEvent[]; now: number; hour: number | null; onPick: (h: number | null) => void }) {
  const [peek, setPeek] = useState<number | null>(null)
  const [stop, setStop] = useState(23)
  const bars = useRef<HTMLDivElement>(null)
  const first = new Date(now).setMinutes(0, 0, 0) - 23 * HOUR

  const tally = useMemo(() => {
    const out = Array<number>(24).fill(0)
    for (const e of rows) {
      const i = Math.floor((e.at - first) / HOUR)
      if (i >= 0 && i < 24) out[i]++
    }
    return out
  }, [rows, first])
  const most = Math.max(1, ...tally)
  const total = tally.reduce((a, n) => a + n, 0)
  const picked = hour === null ? null : Math.round((hour - first) / HOUR)

  const key = (e: KeyboardEvent, i: number) => {
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: 23 }[e.key]
    if (to === undefined || to < 0 || to > 23) return
    e.preventDefault()
    ;(bars.current?.children[to] as HTMLElement).focus()
  }

  const shown = peek !== null ? first + peek * HOUR : hour
  const shownCount = shown === null ? 0 : rows.filter((e) => inHour(e.at, shown)).length

  return (
    <section className="blackbox-strip" aria-label="Activity by hour">
      <div className="blackbox-striphead">
        <p>
          {shown === null ? (
            <>
              <strong>{events(total)}</strong> in the last 24 hours. Pick a bar to see one hour.
            </>
          ) : (
            <>
              <strong>{hourName(shown)}</strong>
              <span>{events(shownCount)}</span>
            </>
          )}
        </p>
        {picked !== null && (
          <div>
            <button type="button" className="iconbtn" aria-label="One hour earlier" disabled={picked <= 0} onClick={() => onPick(hour! - HOUR)}>
              <CaretLeft size={17} weight="bold" />
            </button>
            <button type="button" className="iconbtn" aria-label="One hour later" disabled={picked >= 23} onClick={() => onPick(hour! + HOUR)}>
              <CaretRight size={17} weight="bold" />
            </button>
            <button type="button" className="iconbtn" aria-label="Show all hours"
              onClick={() => {
                ;(bars.current?.children[picked] as HTMLElement | undefined)?.focus()
                onPick(null)
              }}
            >
              <X size={17} weight="bold" />
            </button>
          </div>
        )}
      </div>
      <div ref={bars} className="blackbox-bars" role="group" aria-label="Events per hour. Use the arrow keys to move, Enter to pick." data-picked={picked !== null || undefined} onPointerLeave={() => setPeek(null)}>
        {tally.map((n, i) => {
          const at = first + i * HOUR
          return (
            <button
              key={at}
              type="button"
              tabIndex={i === stop ? 0 : -1}
              aria-pressed={hour === at}
              aria-label={`${hourName(at)}, ${events(n)}`}
              onClick={() => onPick(hour === at ? null : at)}
              onKeyDown={(e) => key(e, i)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setPeek(i)}
              onFocus={() => {
                setStop(i)
                setPeek(i)
              }}
              onBlur={() => setPeek(null)}
            >
              <span data-none={n === 0 || undefined} style={{ height: n ? `${Math.max(8, (n / most) * 100)}%` : undefined }} />
            </button>
          )
        })}
      </div>
      <div className="blackbox-ticks mono" aria-hidden="true">
        {[0, 6, 12, 18].map((i) => (
          <span key={i}>{time(first + i * HOUR).slice(0, 5)}</span>
        ))}
        <span>now</span>
      </div>
    </section>
  )
}

/* ---------- one row ---------- */

const Row = memo(function Row({ e, person, name }: { e: LogEvent; person?: Person; name: string }) {
  const [open, setOpen] = useState(false)
  // Decided once, so only rows that just landed slide in.
  const [isNew] = useState(() => Date.now() - e.at < 2500)
  const id = useId()
  const { label, icon: Icon } = KINDS[e.kind]
  const line = (
    <>
      <time dateTime={new Date(e.at).toISOString()}>{time(e.at)}</time>
      <span className="blackbox-kind">
        <Icon size={16} />
        <span>{label}</span>
      </span>
      <span className="blackbox-who">
        {person ? (
          <Face seed={person.face} size={22} />
        ) : (
          <span className="blackbox-letter" aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </span>
        )}
        <strong>{name}</strong>
      </span>
      <span className="blackbox-what">{e.text}</span>
      <span className="blackbox-demo">{e.demo && <span className="tag">Demo</span>}</span>
      <span className="blackbox-caret">{e.detail && <CaretRight size={14} weight="bold" />}</span>
    </>
  )
  return (
    <li data-id={e.id} data-new={isNew || undefined}>
      {e.detail ? (
        <button type="button" className="blackbox-row" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {line}
        </button>
      ) : (
        <div className="blackbox-row">{line}</div>
      )}
      {e.detail && (
        <p id={id} className="blackbox-detail" hidden={!open}>
          {e.detail}
        </p>
      )}
    </li>
  )
})

/* ---------- page ---------- */

export function Blackbox() {
  const log = useStore((s) => s.log)
  const people = useStore((s) => s.people)
  const tick = useNow()
  const [filter, setFilter] = useState(NO_FILTER)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [frozen, setFrozen] = useState<LogEvent[] | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)

  const change = (patch: Partial<Filter>) => {
    setFilter((f) => ({ ...f, ...patch }))
    setLimit(PAGE_SIZE)
  }

  const source = frozen ?? log
  // The timer can lag a little behind the newest row right after the hour turns.
  const now = Math.max(tick, source[0]?.at ?? 0)
  const top = frozen?.[0]?.id
  const found = top ? log.findIndex((e) => e.id === top) : -1
  const waiting = frozen ? (found < 0 ? log.length : found) : 0

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const { kind, source: from, text, hour } = filter
  /** Everything but the hour, so the bars show what picking one would give you. */
  const anyHour = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean)
    return source.filter((e) => {
      if (kind !== 'all' && e.kind !== kind) return false
      if (from === 'real' && e.demo) return false
      if (!words.length) return true
      const all = `${byId.get(e.actor)?.name ?? personName(e.actor)} ${e.text} ${e.detail ?? ''}`.toLowerCase()
      return words.every((w) => all.includes(w))
    })
  }, [source, byId, kind, from, text])
  const matches = useMemo(() => (hour === null ? anyHour : anyHour.filter((e) => inHour(e.at, hour))), [anyHour, hour])

  const days: { at: number; rows: LogEvent[] }[] = []
  for (const e of matches.slice(0, limit)) {
    const at = startOfDay(e.at)
    if (days.at(-1)?.at !== at) days.push({ at, rows: [] })
    days.at(-1)!.rows.push(e)
  }

  // When rows land above someone who has scrolled down, scroll by the same amount so nothing moves for them.
  // A new filter is a new list, so that one starts from its top.
  const topId = matches[0]?.id
  const last = useRef({ topId, filter })
  useLayoutEffect(() => {
    const before = last.current
    last.current = { topId, filter }
    if (!list.current || !bar.current) return
    const hidden = list.current.getBoundingClientRect().top - bar.current.getBoundingClientRect().bottom
    if (hidden >= 0) return
    if (before.filter !== filter) return window.scrollBy({ top: hidden, behavior: 'instant' })
    if (!topId || !before.topId || before.topId === topId) return
    const find = (id: string) => list.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
    const was = find(before.topId)
    const is = find(topId)
    if (was && is) window.scrollBy({ top: was.offsetTop - is.offsetTop, behavior: 'instant' })
  }, [topId, filter])

  const filtered = kind !== 'all' || from !== 'all' || text.trim() !== '' || hour !== null
  const onlyReal = from === 'real' && kind === 'all' && !text.trim() && hour === null
  const pauseBtn = useRef<HTMLButtonElement>(null)
  const reset = () => {
    change(NO_FILTER)
    // Reset disappears when pressed, so hand focus to its neighbor.
    pauseBtn.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <PageHead title="Blackbox" actions={<SaveButton rows={matches} />}>
        The flight recorder. Everything that happens lands here. Rows tagged Demo are made up.
      </PageHead>

      <div className="card blackbox">
        <Strip rows={anyHour} now={now} hour={hour} onPick={(h) => change({ hour: h })} />

        <div className="blackbox-bar" ref={bar}>
          <div className="blackbox-filters" role="group" aria-label="Filters">
            <label className="blackbox-search">
              <span className="sr">Search the log</span>
              <MagnifyingGlass size={17} />
              <input className="input" type="search" placeholder="Search" value={text} onChange={(e) => change({ text: e.target.value })} />
            </label>
            <Segmented label="Real or everything" value={from} options={SOURCE_OPTIONS} onChange={(v) => change({ source: v })} />
            <Segmented label="Kind" value={kind} options={KIND_OPTIONS} onChange={(v) => change({ kind: v })} />
          </div>
          <div className="blackbox-status">
            <p>
              <span className="num">{filtered ? `${count(matches.length)} of ${events(source.length)}` : events(source.length)}</span>
              {frozen && <strong className="num">{waiting ? `Paused, ${count(waiting)} new waiting` : 'Paused, nothing new yet'}</strong>}
            </p>
            {filtered && (
              <button type="button" className="btn quiet" onClick={reset}>
                Reset
              </button>
            )}
            <button ref={pauseBtn} type="button" className={frozen ? 'btn main-action' : 'btn'} onClick={() => setFrozen(frozen ? null : log)}>
              {frozen ? <Play size={16} weight="fill" /> : <Pause size={16} weight="fill" />}
              {frozen ? 'Resume' : 'Pause'}
            </button>
          </div>
        </div>

        <div className="blackbox-log mono" ref={list}>
          {days.map((d) => (
            <section key={d.at}>
              <h2>{dayName(d.at)}</h2>
              <ol>
                {d.rows.map((e) => {
                  const person = byId.get(e.actor)
                  return <Row key={e.id} e={e} person={person} name={person?.name ?? personName(e.actor)} />
                })}
              </ol>
            </section>
          ))}
        </div>

        {!source.length ? (
          <Empty title="Nothing logged yet">Message someone or add a task and it shows up here.</Empty>
        ) : !matches.length ? (
          <Empty
            title={onlyReal ? 'Nothing real yet' : 'Nothing matches'}
            action={
              <button type="button" className="btn" onClick={reset}>
                {onlyReal ? 'Show everything' : 'Reset filters'}
              </button>
            }
          >
            {onlyReal ? 'Message someone or add a task and it shows up here.' : 'Try fewer filters or a different word.'}
          </Empty>
        ) : null}

        {matches.length > limit && (
          <div className="blackbox-more">
            <span className="muted num">
              Showing {count(limit)} of {count(matches.length)}
            </span>
            <button type="button" className="btn" onClick={() => setLimit(limit + PAGE_SIZE)}>
              Show more
            </button>
          </div>
        )}
      </div>
    </>
  )
}
