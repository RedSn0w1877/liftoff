import { useEffect, useMemo, useRef, useState, type FormEvent, type Ref } from 'react'
import {
  ArrowCounterClockwise,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle,
  CircleNotch,
  PencilSimple,
  Trash,
  User,
  Warning,
  WarningCircle,
  type Icon,
} from '@phosphor-icons/react'
import { Face } from '../components/Face'
import { Empty, PageHead, Segmented, Sheet } from '../components/ui'
import { BrainError, brainReady, secondOpinion } from '../lib/brain'
import { ago, clock, day, useNow } from '../lib/format'
import { go, href } from '../lib/route'
import { decideReport, record, setOpinion, setState, uid, useStore } from '../lib/store'
import type { Person, Report, ReportStatus } from '../lib/types'
import './moderation.css'

type Call = Exclude<ReportStatus, 'open'>
type Tab = 'open' | 'decided' | 'all'
/** A question that is still out (no error yet) or came back broken. */
type Asking = { by: string; error?: string }

const CALLS: Record<Call, { action: string; done: string; would: string; toast: (who: string) => string; tone: string; key: string; icon: Icon }> = {
  kept: { action: 'Keep it up', done: 'Kept up', would: 'would keep it up', toast: (w) => `Kept ${w}'s post up.`, tone: 'good', key: 'K', icon: CheckCircle },
  warned: { action: 'Warn them', done: 'Warned', would: 'would warn them', toast: (w) => `Warned ${w}.`, tone: 'warn', key: 'W', icon: Warning },
  removed: { action: 'Take it down', done: 'Taken down', would: 'would take it down', toast: (w) => `Took down ${w}'s post.`, tone: 'bad', key: 'R', icon: Trash },
}
const ORDER: Call[] = ['kept', 'warned', 'removed']
const EMPTY_DRAFT = { author: '', where: '', reason: '', text: '' }

const isPhone = () => matchMedia('(max-width: 860px)').matches
/** Swap the link without piling up history, so Back on a phone goes to the list. */
const swapTo = (id?: string) => window.location.replace(href('moderation', id))

function summary(reports: Report[]) {
  const decided = reports.filter((r) => r.status !== 'open')
  const waiting = reports.length - decided.length
  const demo = decided.filter((r) => r.demo).length
  const judged = decided.filter((r) => r.opinion)
  const agreed = judged.filter((r) => r.opinion!.call === r.status).length
  const demoNote = !demo ? '' : demo < decided.length ? `, ${demo} of them demo` : demo === 1 ? ', just a demo' : ', all demo'
  return [
    waiting ? `${waiting} waiting on you.` : 'Nothing waiting on you.',
    decided.length ? `${decided.length} decided so far${demoNote}.` : '',
    judged.length ? `You and the AI agreed on ${agreed} of ${judged.length}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

function Outcome({ status }: { status: Call }) {
  const { done, tone, icon: Icon } = CALLS[status]
  return (
    <span className={`moderation-outcome ${tone}`}>
      <Icon size={16} weight="fill" /> {done}
    </span>
  )
}

function Queue({ list, shownId, now, onOpen }: { list: Report[]; shownId?: string; now: number; onOpen: (id: string) => void }) {
  return (
    <section className="moderation-queue" aria-label="Reports">
      {list.length ? (
        <ul>
          {list.map((r) => (
            <li key={r.id}>
              <a
                id={`moderation-row-${r.id}`}
                className="moderation-row"
                href={href('moderation', r.id)}
                aria-current={r.id === shownId ? 'true' : undefined}
                onClick={() => onOpen(r.id)}
              >
                <span className="moderation-row-top">
                  <strong>{r.author}</strong>
                  <time dateTime={new Date(r.at).toISOString()}>{ago(r.at, now)}</time>
                </span>
                <span className="moderation-preview">{r.text}</span>
                <span className="moderation-row-meta">
                  <span>
                    <b>{r.reason}</b> in {r.where}
                  </span>
                  {r.status !== 'open' && <Outcome status={r.status} />}
                  {r.demo && <span className="tag">Demo</span>}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="moderation-none">Nothing in this list.</p>
      )}
      {list.length > 1 && (
        <p className="moderation-keys">
          <kbd>
            <ArrowUp size={12} weight="bold" aria-label="Up" />
          </kbd>
          <kbd>
            <ArrowDown size={12} weight="bold" aria-label="Down" />
          </kbd>
          or <kbd>J</kbd> to move
        </p>
      )}
    </section>
  )
}

function Opinion({ report, person }: { report: Report; person?: Person }) {
  const { call, why } = report.opinion!
  const { would, tone, icon: Icon } = CALLS[call]
  return (
    <div className="moderation-opinion">
      {person ? (
        <Face seed={person.face} size={48} />
      ) : (
        <span className="moderation-mono">
          <User size={22} aria-hidden="true" />
        </span>
      )}
      <div>
        <h3>
          <span className={`moderation-outcome ${tone}`}>
            <Icon size={18} weight="fill" />
          </span>
          {person?.name ?? 'Someone who left'} {would}
        </h3>
        <p>{why}</p>
        {report.status !== 'open' && (
          <p className="muted">{call === report.status ? 'You made the same call.' : 'You went a different way.'}</p>
        )}
      </div>
    </div>
  )
}

interface AskProps {
  report: Report
  asking?: Asking
  picked: string | null
  onPick: (id: string) => void
  onAsk: (p: Person) => void
}

function AskTeammate({ report, asking, picked, onPick, onAsk }: AskProps) {
  const people = useStore((s) => s.people)
  useStore((s) => s.settings) // brainReady() reads these but can't re-render us
  const ready = brainReady()
  const isOpen = report.status === 'open'
  const waiting = Boolean(asking && !asking.error)
  const person = people.find((p) => p.id === picked) ?? people.find((p) => p.team === 'Safety') ?? people[0]
  const reader = people.find((p) => p.id === asking?.by)

  if (!isOpen && !report.opinion && !waiting) return null

  return (
    <section className="moderation-ask" aria-labelledby="moderation-ask-title">
      <div>
        <h2 id="moderation-ask-title">{isOpen ? 'Ask a teammate' : 'What the AI thought'}</h2>
        {isOpen && <p className="muted">They only give advice. You still make the call.</p>}
      </div>

      <div role="status">
        {waiting ? (
          <div className="moderation-opinion">
            {reader && <Face seed={reader.face} size={48} />}
            <p className="moderation-waiting">
              <CircleNotch size={18} weight="bold" /> {reader?.name ?? 'Your teammate'} is reading the post
            </p>
          </div>
        ) : (
          report.opinion && <Opinion report={report} person={people.find((p) => p.id === report.opinion!.by)} />
        )}
      </div>

      {isOpen && asking?.error && (
        <div className="note bad" role="alert">
          <WarningCircle size={18} weight="fill" />
          <p>
            {asking.error} {asking.error.includes('Settings') && <a href={href('settings')}>Open settings</a>}
          </p>
        </div>
      )}

      {isOpen &&
        (!person ? (
          <p>
            Nobody works here yet. <a href={href('crew', 'new')}>Summon someone</a> and they can help.
          </p>
        ) : !ready ? (
          <div className="note">
            <p>
              Your team has no brain hooked up yet. Add your server link and passcode in <a href={href('settings')}>Settings</a>, then come back and ask.
            </p>
          </div>
        ) : (
          <div className="moderation-askrow">
            <label className="sr" htmlFor="moderation-person">
              Who to ask
            </label>
            <select id="moderation-person" className="input" value={person.id} onChange={(e) => onPick(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}, {p.role}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={report.opinion ? 'btn' : 'btn main-action'}
              aria-disabled={waiting}
              onClick={() => !waiting && onAsk(person)}
            >
              {waiting ? 'Asking' : asking?.error ? 'Try again' : report.opinion ? 'Ask again' : 'Ask for advice'}
            </button>
          </div>
        ))}
    </section>
  )
}

function Post({ report }: { report: Report }) {
  return (
    <article className="card moderation-post">
      <header>
        <span className="moderation-mono" aria-hidden="true">
          {Array.from(report.author)[0]?.toUpperCase()}
        </span>
        <div>
          <strong>{report.author}</strong>
          <p>
            {report.where},{' '}
            <time dateTime={new Date(report.at).toISOString()}>
              {day(report.at)} at {clock(report.at)}
            </time>
          </p>
        </div>
      </header>
      <p className="moderation-text">{report.text}</p>
    </article>
  )
}

function AllClear({ titleRef, hasDecided, onLookBack, onWrite }: { titleRef: Ref<HTMLHeadingElement>; hasDecided: boolean; onLookBack: () => void; onWrite: () => void }) {
  return (
    <section className="card moderation-clear">
      <svg width="148" height="112" viewBox="0 0 148 112" aria-hidden="true">
        <path d="M14 62h32l8 14h40l8-14h32v30a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10z" fill="var(--floor)" />
        <path
          d="M14 62 30 30h88l16 32M14 62h32l8 14h40l8-14h32M14 62v30a10 10 0 0 0 10 10h100a10 10 0 0 0 10-10V62"
          fill="none"
          stroke="var(--line-strong)"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <circle cx="74" cy="34" r="24" fill="var(--good)" stroke="var(--surface)" strokeWidth="5" />
        <path className="moderation-tick" d="m63 35 8 8 15-17" pathLength="1" fill="none" stroke="var(--surface)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h2 ref={titleRef} tabIndex={-1}>
        All clear
      </h2>
      <p>You got through every report. Go take a break.</p>
      <div className="moderation-clear-actions">
        {hasDecided && (
          <button type="button" className="btn" onClick={onLookBack}>
            See what you decided
          </button>
        )}
        <button type="button" className="btn quiet" onClick={onWrite}>
          Write a report yourself
        </button>
      </div>
    </section>
  )
}

type Draft = typeof EMPTY_DRAFT
const FIELDS: { key: keyof Draft; label: string; placeholder: string; missing: string }[] = [
  { key: 'author', label: 'Who posted it', placeholder: 'sleepy_fox', missing: 'Add a name.' },
  { key: 'where', label: 'Where it was posted', placeholder: 'Community forum', missing: 'Say where it was posted.' },
  { key: 'reason', label: 'Why it got reported', placeholder: 'Spam, rude, off topic', missing: 'Give a reason.' },
  { key: 'text', label: 'What the post says', placeholder: 'Type the post here', missing: 'Write the post.' },
]

function WriteReport({ draft, onChange, onClose, onSave }: { draft: Draft; onChange: (d: Draft) => void; onClose: () => void; onSave: () => void }) {
  const [tried, setTried] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const blank = FIELDS.find((f) => !draft[f.key].trim())
    if (!blank) return onSave()
    setTried(true)
    document.getElementById(`moderation-${blank.key}`)?.focus()
  }
  return (
    <Sheet
      title="Write a report"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="moderation-form" className="btn main-action">
            Add report
          </button>
        </>
      }
    >
      <form id="moderation-form" className="moderation-form" onSubmit={submit} noValidate>
        <p className="muted">Make one up so you have something to test with. It goes in the queue like any other report.</p>
        {FIELDS.map((f) => {
          const bad = tried && !draft[f.key].trim()
          const shared = {
            id: `moderation-${f.key}`,
            className: 'input',
            value: draft[f.key],
            placeholder: f.placeholder,
            autoComplete: 'off',
            'aria-invalid': bad,
            'aria-describedby': bad ? `moderation-${f.key}-bad` : undefined,
          }
          const set = (value: string) => onChange({ ...draft, [f.key]: value })
          return (
            <div className="field" key={f.key}>
              <label htmlFor={shared.id}>{f.label}</label>
              {f.key === 'text' ? (
                <textarea {...shared} rows={6} maxLength={2000} onChange={(e) => set(e.target.value)} />
              ) : (
                <input {...shared} maxLength={60} onChange={(e) => set(e.target.value)} />
              )}
              {bad && (
                <p className="moderation-bad" id={`moderation-${f.key}-bad`}>
                  {f.missing}
                </p>
              )}
            </div>
          )
        })}
      </form>
    </Sheet>
  )
}

export function Moderation({ arg }: { arg: string | null }) {
  const saved = useStore((s) => s.reports)
  const now = useNow()
  const reports = useMemo(() => [...saved].sort((a, b) => b.at - a.at), [saved])
  const open = reports.filter((r) => r.status === 'open')
  const decided = reports.filter((r) => r.status !== 'open')

  const linked = arg ? reports.find((r) => r.id === arg) : undefined
  const [tab, setTab] = useState<Tab>(linked && linked.status !== 'open' ? 'decided' : 'open')
  const list = tab === 'open' ? open : tab === 'decided' ? decided : reports
  const shown = arg ? linked : (list.find((r) => r.status === 'open') ?? list[0])

  const [asks, setAsks] = useState<Record<string, Asking | undefined>>({})
  const [picked, setPicked] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [toast, setToast] = useState<{ id: string; text: string } | null>(null)
  const [hold, setHold] = useState(false)

  const title = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const lastDecision = useRef(0)

  // When the founder moves to another report, bring focus and scroll along.
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    if (shown) document.getElementById(`moderation-row-${shown.id}`)?.scrollIntoView({ block: 'nearest' })
    title.current?.focus({ preventScroll: true })
    title.current?.scrollIntoView({ block: 'nearest' })
  }, [arg, shown?.id])

  useEffect(() => {
    if (!toast || hold) return
    const t = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(t)
  }, [toast, hold])

  const moveTo = (id?: string) => {
    if ((id ?? null) !== arg) moved.current = true
    swapTo(id)
  }

  const changeTab = (next: Tab) => {
    setTab(next)
    if (arg) swapTo()
  }

  const decide = (r: Report, call: Call) => {
    // A double click would land on the next report, so ignore anything this fast.
    if (r.status !== 'open' || Date.now() - lastDecision.current < 600) return
    lastDecision.current = Date.now()
    const at = reports.indexOf(r)
    const next = reports.slice(at + 1).find((x) => x.status === 'open') ?? open.find((x) => x.id !== r.id)
    if (!next) setTab('open')
    moveTo(next?.id)
    moved.current = true
    decideReport(r.id, call)
    setHold(false)
    setToast({ id: r.id, text: CALLS[call].toast(r.author) })
  }

  const reopen = (id: string) => {
    if (tab === 'decided') setTab('open')
    moveTo(id)
    decideReport(id, 'open')
    setToast(null)
    // The button that was just pressed goes away, so don't leave focus nowhere.
    if (id === shown?.id) title.current?.focus({ preventScroll: true })
  }

  const ask = async (r: Report, p: Person) => {
    const mark = (a?: Asking) => setAsks((all) => ({ ...all, [r.id]: a }))
    mark({ by: p.id })
    try {
      setOpinion(r.id, await secondOpinion(p, r))
      mark()
    } catch (e) {
      mark({ by: p.id, error: e instanceof BrainError ? e.message : 'Something broke on the way back. Try again.' })
    }
  }

  const save = () => {
    const r: Report = {
      id: uid(),
      author: draft.author.trim(),
      where: draft.where.trim(),
      reason: draft.reason.trim(),
      text: draft.text.trim(),
      at: Date.now(),
      status: 'open',
      demo: false,
    }
    moved.current = true
    go('moderation', r.id)
    setState((s) => ({ reports: [r, ...s.reports] }))
    record('you', 'safety', `reported a post by ${r.author}`, r.text)
    setDraft(EMPTY_DRAFT)
    setWriting(false)
    if (tab === 'decided') setTab('open')
  }

  // No dependency list on purpose: the handler always needs the newest report and list.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || isPhone()) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
      if (document.querySelector('dialog[open]')) return
      const key = e.key.toLowerCase()
      const step = key === 'arrowdown' || key === 'j' ? 1 : key === 'arrowup' ? -1 : 0
      if (step && list.length) {
        e.preventDefault()
        const from = list.findIndex((r) => r.id === shown?.id)
        const to = list[Math.min(list.length - 1, Math.max(0, from + step))]
        if (to.id !== shown?.id) moveTo(to.id)
        return
      }
      const call = ORDER.find((c) => CALLS[c].key.toLowerCase() === key)
      if (call && shown && !e.repeat) decide(shown, call)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const tabs = [
    { value: 'open', label: `Open (${open.length})` },
    { value: 'decided', label: 'Decided' },
    { value: 'all', label: 'All' },
  ] as const

  return (
    <div className="moderation" data-view={arg ? 'report' : 'list'}>
      <div className="moderation-top">
        <PageHead
          title="Moderation"
          actions={
            <button type="button" className="btn" onClick={() => setWriting(true)}>
              <PencilSimple size={17} /> Write a report yourself
            </button>
          }
        >
          {summary(reports)}
        </PageHead>
        <Segmented label="Which reports to show" value={tab} options={tabs} onChange={changeTab} />
      </div>

      {!arg && !list.length ? (
        tab === 'decided' ? (
          <Empty
            title="Nothing decided yet"
            action={
              <button type="button" className="btn" onClick={() => changeTab('open')}>
                Go to open reports
              </button>
            }
          >
            Once you make a call on a report, it shows up here.
          </Empty>
        ) : (
          <AllClear titleRef={title} hasDecided={decided.length > 0} onLookBack={() => changeTab('decided')} onWrite={() => setWriting(true)} />
        )
      ) : (
        <div className="moderation-panes">
          <Queue
            list={list}
            shownId={shown?.id}
            now={now}
            onOpen={(id) => {
              if (id !== arg) moved.current = true
            }}
          />
          <div className="moderation-detail">
            <a className="moderation-back" href={href('moderation')}>
              <ArrowLeft size={18} weight="bold" /> Back to reports
            </a>
            {shown ? (
              <div className="moderation-report" key={shown.id}>
                <div className="moderation-title">
                  <h2 ref={title} tabIndex={-1}>
                    Reported: {shown.reason}
                  </h2>
                  {shown.demo && <span className="tag">Demo</span>}
                </div>
                <Post report={shown} />
                {shown.status === 'open' ? (
                  <div>
                    <div className="moderation-calls" role="group" aria-label="Your call">
                      {ORDER.map((c) => {
                        const { action, key, icon: Icon } = CALLS[c]
                        return (
                          <button key={c} type="button" className="btn" data-call={c} aria-keyshortcuts={key} onClick={() => decide(shown, c)}>
                            <Icon size={18} /> {action} <kbd aria-hidden="true">{key}</kbd>
                          </button>
                        )
                      })}
                    </div>
                    <p className="moderation-hint">This only marks the report here. Nobody gets a message, and you can undo it.</p>
                  </div>
                ) : (
                  <div className="moderation-decided">
                    <Outcome status={shown.status} />
                    <button type="button" className="btn" onClick={() => reopen(shown.id)}>
                      <ArrowCounterClockwise size={17} /> Reopen it
                    </button>
                  </div>
                )}
                <AskTeammate report={shown} asking={asks[shown.id]} picked={picked} onPick={setPicked} onAsk={(p) => void ask(shown, p)} />
              </div>
            ) : (
              <Empty
                title="Can't find that report"
                action={
                  <a className="btn" href={href('moderation')}>
                    See all reports
                  </a>
                }
              >
                The link might be old, or the app got reset.
              </Empty>
            )}
          </div>
        </div>
      )}

      <div className="moderation-toastwrap" role="status">
        {toast && (
          <div
            className="moderation-toast"
            key={toast.id}
            onMouseEnter={() => setHold(true)}
            onMouseLeave={() => setHold(false)}
            onFocus={() => setHold(true)}
            onBlur={() => setHold(false)}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => reopen(toast.id)}>
              Undo
            </button>
          </div>
        )}
      </div>

      {writing && <WriteReport draft={draft} onChange={setDraft} onClose={() => setWriting(false)} onSave={save} />}
    </div>
  )
}
