import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as DownEvent } from 'react'
import { ArrowRight, ArrowUUpLeft, CaretDown, ChatCircleDots, Check, CheckCircle, DotsThree, Plus, Trash, User } from '@phosphor-icons/react'
import { Face } from '../components/Face'
import { Empty, PageHead, Segmented } from '../components/ui'
import { brainReady, send } from '../lib/brain'
import { ago, useNow } from '../lib/format'
import { go, href } from '../lib/route'
import { addTask, assignTask, moveTask, removeTask, useStore } from '../lib/store'
import type { Person, Task, TaskStatus } from '../lib/types'
import './work.css'

const COLUMNS: { value: TaskStatus; label: string; empty: string }[] = [
  { value: 'todo', label: 'To do', empty: 'Nothing waiting. Add something up top.' },
  { value: 'doing', label: 'In progress', empty: "Nobody's started anything." },
  { value: 'done', label: 'Done', empty: 'Nothing finished yet.' },
]
const LABEL: Record<TaskStatus, string> = { todo: 'To do', doing: 'In progress', done: 'Done' }

/** The usual next step gets its own button. Any other move sits behind the dots. */
const NEXT: Partial<Record<TaskStatus, { to: TaskStatus; label: string }>> = {
  todo: { to: 'doing', label: 'Start' },
  doing: { to: 'done', label: 'Mark done' },
}
const OTHER: Record<TaskStatus, { to: TaskStatus; label: string }[]> = {
  todo: [{ to: 'done', label: 'Move to Done' }],
  doing: [{ to: 'todo', label: 'Back to To do' }],
  done: [
    { to: 'doing', label: 'Back to In progress' },
    { to: 'todo', label: 'Back to To do' },
  ],
}

const firstName = (p: Person) => p.name.trim().split(/\s+/)[0]
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const column = (status: TaskStatus) => document.getElementById(`work-col-${status}`)

function QuickAdd({ people, onAdd }: { people: Person[]; onAdd: (t: Task) => void }) {
  const [title, setTitle] = useState('')
  const [pick, setPick] = useState('')
  const input = useRef<HTMLInputElement>(null)
  // The picked person could have been let go since.
  const assignee = people.some((p) => p.id === pick) ? pick : ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onAdd(addTask(title.trim(), assignee || null))
    setTitle('')
    input.current?.focus()
  }
  return (
    <form className="work-add" onSubmit={submit}>
      <input
        ref={input}
        className="input"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="What needs doing?"
        aria-label="New task"
        maxLength={140}
        autoComplete="off"
        enterKeyHint="done"
      />
      <select className="input" value={assignee} onChange={(e) => setPick(e.target.value)} aria-label="Who should do it">
        <option value="">Nobody yet</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <button type="submit" className="btn main-action" disabled={!title.trim()}>
        <Plus size={17} weight="bold" /> Add task
      </button>
    </form>
  )
}

function Filter({ people, value, onChange }: { people: Person[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <div className="work-filter" role="group" aria-label="Show tasks for">
      <button type="button" className="work-all" aria-pressed={value === null} onClick={() => onChange(null)}>
        Everyone
      </button>
      {people.map((p) => {
        const on = p.id === value
        return (
          <button key={p.id} type="button" aria-pressed={on} aria-label={p.name} title={p.name} onClick={() => onChange(on ? null : p.id)}>
            <Face seed={p.face} size={32} />
            {on && <span>{firstName(p)}</span>}
          </button>
        )
      })}
    </div>
  )
}

function AskUpdate({ task, person }: { task: Task; person: Person }) {
  useStore((s) => s.settings) // brainReady() reads this but doesn't watch it
  const thread = `dm:${person.id}`
  const replying = useStore((s) => s.messages.some((m) => m.threadId === thread && m.streaming))
  const icon = <ChatCircleDots size={17} />

  if (!brainReady())
    return (
      <a className="btn quiet work-ask" href={href('settings')}>
        {icon} Hook up a brain to ask
      </a>
    )
  if (replying)
    return (
      <a className="btn quiet work-ask" href={href('chat', thread)}>
        {icon} <span>{firstName(person)} is replying, take a look</span>
      </a>
    )
  return (
    <button
      type="button"
      className="btn quiet work-ask"
      onClick={() => {
        void send(thread, `Hey, how's "${task.title}" going?`)
        go('chat', thread)
      }}
    >
      {icon} Ask for an update
    </button>
  )
}

interface TileProps {
  task: Task
  people: Person[]
  now: number
  landed: boolean
  dragging: boolean
  onMove: (task: Task, to: TaskStatus) => void
  onAssign: (task: Task, to: Person | null) => void
  onDelete: (task: Task) => void
  onDown: (e: DownEvent<HTMLElement>, task: Task) => void
}

function Tile({ task, people, now, landed, dragging, onMove, onAssign, onDelete, onDown }: TileProps) {
  const [open, setOpen] = useState(false)
  const [sure, setSure] = useState(false)
  const dots = useRef<HTMLButtonElement>(null)
  const person = people.find((p) => p.id === task.assignee)
  const maker = people.find((p) => p.id === task.createdBy)
  const next = NEXT[task.status]
  const about = <span className="sr">: {task.title}</span>

  const close = () => {
    setOpen(false)
    setSure(false)
    dots.current?.focus()
  }

  return (
    <li
      id={`work-task-${task.id}`}
      className="work-task"
      tabIndex={-1}
      data-landed={landed || undefined}
      data-dragging={dragging || undefined}
      onPointerDown={(e) => onDown(e, task)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) close()
      }}
    >
      <div className="work-top">
        {task.status === 'done' && (
          <span className="work-check">
            <CheckCircle size={20} weight="fill" />
          </span>
        )}
        <h3>{task.title}</h3>
        <button
          ref={dots}
          type="button"
          className="iconbtn"
          aria-expanded={open}
          aria-label={`More options: ${task.title}`}
          onClick={() => {
            setOpen(!open)
            setSure(false)
          }}
        >
          <DotsThree size={20} weight="bold" />
        </button>
      </div>
      <p className="work-age">
        {task.createdBy === 'you' ? 'Added' : `${maker ? firstName(maker) : 'Someone who left'} added this`}{' '}
        <time dateTime={new Date(task.at).toISOString()}>{ago(task.at, now)}</time>
      </p>

      {task.status === 'doing' && person && <AskUpdate task={task} person={person} />}

      <div className="work-foot">
        <span className="work-who">
          {person ? (
            <Face seed={person.face} size={26} />
          ) : (
            <span className="work-nobody">
              <User size={15} />
            </span>
          )}
          <span className="work-name">{person ? firstName(person) : 'Nobody yet'}</span>
          <CaretDown size={12} weight="bold" />
          {/* Sits invisibly on top, so you get the phone's own picker. */}
          <select
            value={person?.id ?? ''}
            aria-label={`Who's on it: ${task.title}`}
            onChange={(e) => onAssign(task, people.find((p) => p.id === e.target.value) ?? null)}
          >
            <option value="">Nobody yet</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </span>
        {next && (
          <button type="button" className="btn" onClick={() => onMove(task, next.to)}>
            {next.to === 'done' && <Check size={15} weight="bold" />}
            {next.label}
            {about}
          </button>
        )}
      </div>

      {open && !sure && (
        <div className="work-menu">
          {OTHER[task.status].map((o) => (
            <button key={o.to} type="button" className="btn quiet" onClick={() => onMove(task, o.to)}>
              {o.to === 'done' ? <ArrowRight size={16} /> : <ArrowUUpLeft size={16} />}
              {o.label}
              {about}
            </button>
          ))}
          <button type="button" className="btn quiet danger" onClick={() => setSure(true)}>
            <Trash size={16} /> Delete
            {about}
          </button>
        </div>
      )}
      {open && sure && (
        <div className="work-sure" role="group" aria-label="Delete this task?">
          <p>Delete this for good?</p>
          <button type="button" className="btn danger" onClick={() => onDelete(task)}>
            Delete
          </button>
          <button type="button" className="btn quiet" onClick={close} autoFocus>
            Keep it
          </button>
        </div>
      )}
    </li>
  )
}

/** Mouse and pen dragging. Touch uses the buttons, so scrolling never grabs a task. */
function useDrag(onDrop: (task: Task, to: TaskStatus) => void) {
  const board = useRef<HTMLDivElement>(null)
  const cancel = useRef<(() => void) | null>(null)
  const [drag, setDrag] = useState<{ id: string; over: TaskStatus | null } | null>(null)
  useEffect(() => () => cancel.current?.(), [])

  const onDown = (e: DownEvent<HTMLElement>, task: Task) => {
    if (e.button !== 0 || e.pointerType === 'touch' || !board.current || !matchMedia('(min-width: 861px)').matches) return
    if ((e.target as Element).closest('button, a, select')) return
    cancel.current?.()

    const el = e.currentTarget
    const tile = el.getBoundingClientRect()
    const area = board.current.getBoundingClientRect()
    const { pageX, pageY } = e
    let moving = false
    let over: TaskStatus | null = null

    const move = (ev: PointerEvent) => {
      const dx = ev.pageX - pageX
      const dy = ev.pageY - pageY
      if (!moving && Math.hypot(dx, dy) < 6) return
      // Stay inside the board, or the page would grow scrollbars.
      const x = clamp(dx, area.left - tile.left, area.right - tile.right)
      const y = clamp(dy, area.top - tile.top, area.bottom - tile.bottom)
      el.style.transform = `translate(${x}px, ${y}px) rotate(1deg)`
      const hit = COLUMNS.find(({ value }) => {
        const box = column(value)?.getBoundingClientRect()
        return box && ev.clientX >= box.left && ev.clientX <= box.right
      })?.value
      const target = hit && hit !== task.status ? hit : null
      if (!moving || target !== over) setDrag({ id: task.id, over: target })
      moving = true
      over = target
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('keydown', key)
      cancel.current = null
      el.style.transform = ''
      setDrag(null)
    }
    const drop = () => {
      end()
      if (over) onDrop(task, over)
    }
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') end()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keydown', key)
    cancel.current = end
  }
  return { board, drag, onDown }
}

/** The task that just became done, no matter who moved it. Clears itself after a moment. */
function useLanded(tasks: Task[]) {
  const before = useRef<Map<string, TaskStatus> | null>(null)
  const [landed, setLanded] = useState<string | null>(null)
  useLayoutEffect(() => {
    const was = before.current
    before.current = new Map(tasks.map((t) => [t.id, t.status]))
    const hit = was && tasks.find((t) => t.status === 'done' && was.has(t.id) && was.get(t.id) !== 'done')
    if (hit) setLanded(hit.id)
  }, [tasks])
  useEffect(() => {
    if (!landed) return
    const t = setTimeout(() => setLanded(null), 2200)
    return () => clearTimeout(t)
  }, [landed])
  return landed
}

interface Notice {
  text: string
  title: string
  /** Column the task went to, so phones can jump there. */
  to?: TaskStatus
}

export function Work() {
  const tasks = useStore((s) => s.tasks)
  const people = useStore((s) => s.people)
  const now = useNow()
  const [picked, setPicked] = useState<string | null>(null)
  const [shown, setShown] = useState<TaskStatus>('todo')
  const [notice, setNotice] = useState<Notice | null>(null)
  const refocus = useRef<{ id: string; from: TaskStatus } | null>(null)
  const landed = useLanded(tasks)

  const person = people.find((p) => p.id === picked)
  const only = person?.id
  const visible = useMemo(() => (only ? tasks.filter((t) => t.assignee === only) : tasks), [tasks, only])
  const byStatus = useMemo(
    () => ({
      todo: visible.filter((t) => t.status === 'todo'),
      doing: visible.filter((t) => t.status === 'doing'),
      done: visible.filter((t) => t.status === 'done'),
    }),
    [visible],
  )

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(t)
  }, [notice])

  // Moving or deleting removes the button you just pressed, so put focus somewhere useful.
  useEffect(() => {
    const spot = refocus.current
    if (!spot) return
    refocus.current = null
    const tile = document.getElementById(`work-task-${spot.id}`)
    const el = tile?.offsetParent ? tile : column(spot.from)
    el?.focus({ preventScroll: true })
    if (el === tile && el?.matches(':focus-visible')) el.scrollIntoView({ block: 'nearest' })
  }, [tasks])

  const move = (task: Task, to: TaskStatus) => {
    moveTask(task.id, to)
    setNotice({ text: to === 'done' ? "Nice, that's done." : `Moved to ${LABEL[to]}.`, title: task.title, to })
  }
  const moveByButton = (task: Task, to: TaskStatus) => {
    refocus.current = { id: task.id, from: task.status }
    move(task, to)
  }
  const assign = (task: Task, to: Person | null) => {
    assignTask(task.id, to?.id ?? null)
    setNotice({ text: to ? `${firstName(to)} has it now.` : "Nobody's on it now.", title: task.title })
  }
  const remove = (task: Task) => {
    refocus.current = { id: task.id, from: task.status }
    removeTask(task.id)
    setNotice({ text: 'Deleted.', title: task.title })
  }
  const added = (task: Task) => {
    // Make sure the new task is on screen.
    if (only && task.assignee !== only) setPicked(null)
    setShown('todo')
    setNotice({ text: 'Added to To do.', title: task.title })
  }

  const { board, drag, onDown } = useDrag(move)
  const hasDemo = tasks.some((t) => /^t\d$/.test(t.id))

  return (
    <>
      <PageHead title="Work">Who's doing what. Your people can add and move tasks too, just ask in chat.</PageHead>

      <QuickAdd people={people} onAdd={added} />
      {people.length > 0 && tasks.length > 0 && <Filter people={people} value={only ?? null} onChange={setPicked} />}

      {tasks.length === 0 ? (
        <Empty
          title="The board's clear"
          action={
            <a className="btn" href={href('chat', 'room:all')}>
              <ChatCircleDots size={17} /> Ask the team for ideas
            </a>
          }
        >
          Add a task up top, or get someone to add one for you.
        </Empty>
      ) : person && visible.length === 0 ? (
        <Empty
          title={`Nothing for ${firstName(person)} right now`}
          action={
            <button type="button" className="btn" onClick={() => setPicked(null)}>
              Show everyone's tasks
            </button>
          }
        >
          Pick their name when you add a task and it shows up here.
        </Empty>
      ) : (
        <>
          <div className="work-switch">
            <Segmented
              label="Column"
              value={shown}
              options={COLUMNS.map((c) => ({ value: c.value, label: `${c.label} ${byStatus[c.value].length}` }))}
              onChange={setShown}
            />
          </div>
          <div className="work-board" ref={board} data-dragging={drag ? true : undefined}>
            {COLUMNS.map((c) => (
              <section
                key={c.value}
                id={`work-col-${c.value}`}
                className="work-col"
                aria-label={c.label}
                tabIndex={-1}
                data-shown={shown === c.value || undefined}
                data-over={drag?.over === c.value || undefined}
              >
                <div className="work-colhead">
                  <h2>{c.label}</h2>
                  <span className="num">{byStatus[c.value].length}</span>
                  {drag?.over === c.value ? (
                    <span className="work-hint">Drop it here</span>
                  ) : (
                    c.value === 'done' && landed && <span className="work-hint work-nice">Nice one</span>
                  )}
                </div>
                {byStatus[c.value].length ? (
                  <ul>
                    {byStatus[c.value].map((t) => (
                      <Tile
                        key={t.id}
                        task={t}
                        people={people}
                        now={now}
                        landed={landed === t.id}
                        dragging={drag?.id === t.id}
                        onMove={moveByButton}
                        onAssign={assign}
                        onDelete={remove}
                        onDown={onDown}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="work-none">{person ? `Nothing here for ${firstName(person)}.` : c.empty}</p>
                )}
              </section>
            ))}
          </div>
        </>
      )}
      {hasDemo && <p className="work-demo">The tasks that were here when you started are demo ones. Delete them whenever.</p>}

      <div className="work-notice" role="status">
        {notice && (
          <div>
            <span>
              {notice.text}
              <span className="sr"> {notice.title}</span>
            </span>
            {notice.to && notice.to !== shown && (
              <button
                type="button"
                onClick={() => {
                  setShown(notice.to!)
                  setNotice(null)
                }}
              >
                See it
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}
