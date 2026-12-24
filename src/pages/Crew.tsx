import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { ArrowsClockwise, ChatCircleDots, CircleNotch, Plus, X } from '@phosphor-icons/react'
import { Face, STATUS_TEXT } from '../components/Face'
import { Empty, PageHead, Segmented, Sheet } from '../components/ui'
import { BrainError, brainReady, dreamUp, MODELS } from '../lib/brain'
import { cents, count } from '../lib/format'
import { go, href } from '../lib/route'
import { addPerson, record, removePerson, updatePerson, useStore } from '../lib/store'
import type { Effort, Person, Status, Task, Team } from '../lib/types'
import './crew.css'

const TEAMS: Team[] = ['Build', 'Design', 'Growth', 'Support', 'Safety']
const FILTERS = [{ value: 'All' as const, label: 'All' }, ...TEAMS.map((t) => ({ value: t, label: t }))]
const STATUSES = (['free', 'busy', 'away'] as Status[]).map((s) => ({ value: s, label: STATUS_TEXT[s] }))
const EFFORTS: { value: Effort; label: string; hint: string }[] = [
  { value: 'low', label: 'Quick', hint: 'Fast answers, lowest cost.' },
  { value: 'medium', label: 'Normal', hint: 'Good for most things.' },
  { value: 'high', label: 'Deep', hint: 'Takes its time. Slower and costs more.' },
]
const WISHES = ['A blunt marketer who hates fluff', 'Someone to write our help pages', 'A data nerd who always asks why', 'A calm person for angry emails']
const MAX_TRAITS = 3

const modelLabel = (p: Person) => MODELS.find((m) => m.id === p.model)?.label ?? p.model
const newFace = () => Math.floor(Math.random() * 100_000)
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const closeSheet = () => go('crew')

/* ---------- roster ---------- */

function PersonRow({ person, task }: { person: Person; task?: Task }) {
  return (
    <li className="crew-row">
      <Face seed={person.face} size={48} status={person.status} />
      <div className="crew-who">
        <a className="crew-name" href={href('crew', person.id)}>
          {person.name}
        </a>
        <span>{person.role}</span>
      </div>
      <div className="crew-meta">
        <span>{person.team}</span>
        <span className="crew-status">
          <b>{STATUS_TEXT[person.status]}</b>
          {task && <span>{task.title}</span>}
        </span>
        <span>{modelLabel(person)}</span>
      </div>
      <a className="btn crew-chat" href={href('chat', `dm:${person.id}`)} aria-label={`Chat with ${person.name}`}>
        <ChatCircleDots size={19} />
        <span>Chat</span>
      </a>
    </li>
  )
}

export function Crew({ arg }: { arg: string | null }) {
  const people = useStore((s) => s.people)
  const tasks = useStore((s) => s.tasks)
  const [team, setTeam] = useState<Team | 'All'>('All')
  const shown = team === 'All' ? people : people.filter((p) => p.team === team)
  const open = people.find((p) => p.id === arg)
  const summonLink = (
    <a className="btn main-action" href={href('crew', 'new')}>
      <Plus size={17} weight="bold" /> Summon someone
    </a>
  )

  return (
    <>
      <PageHead title="Crew" actions={people.length > 0 && summonLink}>
        {people.length > 0 && `${people.length} ${people.length === 1 ? 'person' : 'people'}, each with their own brain. Pick one to see how they think.`}
      </PageHead>

      {people.length > 0 && (
        <div className="crew-filter">
          <Segmented label="Filter by team" value={team} options={FILTERS} onChange={setTeam} />
        </div>
      )}

      <section className="card crew-list" aria-label="People">
        {shown.length > 0 ? (
          <>
            <div className="crew-cols" aria-hidden="true">
              <span>Name</span>
              <span>Team</span>
              <span>Status</span>
              <span>Brain</span>
            </div>
            <ul>
              {shown.map((p) => (
                <PersonRow key={p.id} person={p} task={tasks.find((t) => t.assignee === p.id && t.status === 'doing')} />
              ))}
            </ul>
          </>
        ) : people.length === 0 ? (
          <Empty title="Nobody works here yet" action={summonLink}>
            Say who you need and they'll show up at a desk.
          </Empty>
        ) : (
          <Empty
            title={`Nobody on ${team} yet`}
            action={
              <button type="button" className="btn" onClick={() => setTeam('All')}>
                Show everyone
              </button>
            }
          >
            Summon someone and put them on this team.
          </Empty>
        )}
      </section>

      {arg === 'new' && <Summon />}
      {open && <Profile key={open.id} person={open} />}
    </>
  )
}

/* ---------- fields both sheets use ---------- */

function TraitsField({ traits, onChange }: { traits: string[]; onChange: (t: string[]) => void }) {
  const id = useId()
  const box = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const full = traits.length >= MAX_TRAITS

  const add = (raw: string) => {
    const fresh = raw.split(',').map((t) => t.trim()).filter(Boolean)
    if (fresh.length) onChange([...new Set([...traits, ...fresh])].slice(0, MAX_TRAITS))
    setText('')
  }

  return (
    <div className="field">
      <label htmlFor={id}>Personality</label>
      {traits.length > 0 && (
        <ul className="crew-traits">
          {traits.map((t) => (
            <li key={t}>
              <button
                type="button"
                aria-label={`Remove ${t}`}
                onClick={() => {
                  onChange(traits.filter((x) => x !== t))
                  box.current?.focus()
                }}
              >
                {t} <X size={13} weight="bold" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* Read-only instead of disabled when full, so focus has somewhere to go. */}
      <input
        ref={box}
        id={id}
        className="input"
        value={text}
        readOnly={full}
        maxLength={28}
        placeholder={full ? "That's 3. Take one off to swap." : 'Like: patient, bad puns'}
        aria-describedby={`${id}-hint`}
        enterKeyHint="done"
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value))}
        onBlur={() => add(text)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          add(text)
        }}
      />
      <span className="hint" id={`${id}-hint`}>
        Up to 3. Press enter after each one.
      </span>
    </div>
  )
}

type Mind = Pick<Person, 'brief' | 'traits' | 'model' | 'effort'>

/** `children` slot in after personality. */
function MindFields({ id, value, set, error, children }: { id: string; value: Mind; set: (p: Partial<Mind>) => void; error?: string; children?: ReactNode }) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-brief`}>How they work</label>
        <textarea
          id={`${id}-brief`}
          className="input"
          rows={3}
          maxLength={600}
          value={value.brief}
          placeholder="Like: Keeps it short. Always asks who it's for."
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-brief-error` : undefined}
          onChange={(e) => set({ brief: e.target.value })}
        />
        <FieldError id={`${id}-brief-error`} text={error} />
      </div>
      <TraitsField traits={value.traits} onChange={(traits) => set({ traits })} />
      {children}
      <fieldset className="field crew-plain">
        <legend>Brain</legend>
        <div className="crew-models">
          {MODELS.map((m) => (
            <label key={m.id}>
              <input type="radio" name={`${id}-model`} checked={value.model === m.id} onChange={() => set({ model: m.id })} />
              <strong>{m.label}</strong>
              <span>{m.note}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <span className="label">How hard they think</span>
        <Segmented label="How hard they think" value={value.effort} options={EFFORTS} onChange={(effort) => set({ effort })} />
        <span className="hint" aria-live="polite">
          {EFFORTS.find((e) => e.value === value.effort)?.hint}
        </span>
      </div>
    </>
  )
}

/** A link out of a half-filled form gets the same "you haven't saved" step as the close button. */
function holdLink(e: MouseEvent, unsaved: boolean, warn: () => void) {
  if (!unsaved || !(e.target as Element).closest('a')) return
  e.preventDefault()
  warn()
}

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <span className="crew-error" id={id}>
      {text}
    </span>
  ) : null
}

/* ---------- summon ---------- */

type NewHire = Omit<Person, 'id' | 'joinedAt' | 'status' | 'notes'>
type Needed = 'name' | 'role' | 'brief'

const NEEDED: Record<Needed, string> = {
  name: 'They need a name.',
  role: "What's their job here?",
  brief: 'Say a little about how they work.',
}

/** The new desk. Faces flick by while dreaming, then someone sits down and the screen turns on. */
function Stage({ hire, dreaming, ready, landed, onShuffle }: { hire: NewHire; dreaming: boolean; ready: boolean; landed: number; onShuffle: () => void }) {
  const [passing, setPassing] = useState(hire.face)
  useEffect(() => {
    if (!dreaming || lessMotion()) return
    const t = setInterval(() => setPassing(newFace()), 170)
    return () => clearInterval(t)
  }, [dreaming])

  return (
    <div className="crew-stage" data-dreaming={dreaming} data-ready={ready && !dreaming}>
      <span className="crew-desk" aria-hidden="true">
        <span className="crew-screen" />
        <span className="crew-keys" />
      </span>
      <div className={landed ? 'crew-sitter crew-arrive' : 'crew-sitter'} key={landed}>
        <Face seed={dreaming ? passing : hire.face} size={92} />
        <strong>{dreaming ? 'Dreaming someone up' : hire.name.trim() || 'Your new hire'}</strong>
        <span>{dreaming ? 'This takes a few seconds' : hire.role.trim() || 'No job yet'}</span>
      </div>
      <button type="button" className="btn" onClick={onShuffle} disabled={dreaming}>
        <ArrowsClockwise size={17} /> New look
      </button>
    </div>
  )
}

function Summon() {
  useStore((s) => s.settings) // brainReady() isn't reactive by itself
  const brain = brainReady()
  const id = useId()
  const stage = useRef<HTMLDivElement>(null)
  const dreamStop = useRef<AbortController>(null)
  useEffect(() => () => dreamStop.current?.abort(), [])
  const [wish, setWish] = useState('')
  const [dreaming, setDreaming] = useState(false)
  const [problem, setProblem] = useState('')
  const [landed, setLanded] = useState(0)
  const [tried, setTried] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [hire, setHire] = useState<NewHire>(() => ({
    name: '',
    role: '',
    team: 'Build',
    brief: '',
    traits: [],
    face: newFace(),
    model: 'claude-opus-5-6',
    effort: 'medium',
  }))

  const missing = (Object.keys(NEEDED) as Needed[]).filter((k) => !hire[k].trim())
  const errorFor = (k: Needed) => (tried && missing.includes(k) ? NEEDED[k] : undefined)
  const ready = missing.length === 0
  const started = dreaming || missing.length < 3
  const set = (patch: Partial<NewHire>) => {
    setLeaving(false)
    setHire((h) => ({ ...h, ...patch }))
  }

  useEffect(() => {
    if (landed) stage.current?.scrollIntoView({ block: 'start', behavior: lessMotion() ? 'auto' : 'smooth' })
  }, [landed])

  async function dream(e?: FormEvent) {
    e?.preventDefault()
    if (dreaming || !wish.trim()) return
    setDreaming(true)
    setProblem('')
    setLeaving(false)
    try {
      dreamStop.current = new AbortController()
      const draft = await dreamUp(wish.trim(), dreamStop.current.signal)
      set({ ...draft, traits: [...new Set(draft.traits)], face: newFace() })
      setTried(false)
      setLanded((n) => n + 1)
    } catch (err) {
      setProblem(err instanceof BrainError ? err.message : 'That one got away. Try again.')
    } finally {
      setDreaming(false)
    }
  }

  function summon(e: FormEvent) {
    e.preventDefault()
    if (dreaming) return
    if (missing.length) {
      setTried(true)
      document.getElementById(`${id}-${missing[0]}`)?.focus()
      return
    }
    const person = addPerson({ ...hire, name: hire.name.trim(), role: hire.role.trim(), brief: hire.brief.trim(), notes: '' })
    go('chat', `dm:${person.id}`)
  }

  const close = () => (started && !leaving ? setLeaving(true) : closeSheet())

  return (
    <Sheet
      title="Summon someone"
      onClose={close}
      foot={
        <div className="crew-foot">
          <span role="status">{leaving && 'Leave now and you lose this one.'}</span>
          <button type="button" className={leaving ? 'btn danger' : 'btn quiet'} onClick={close}>
            {leaving ? 'Throw it away' : 'Cancel'}
          </button>
          <button type="submit" form={`${id}-form`} className={ready || !brain ? 'btn main-action' : 'btn'} disabled={dreaming}>
            Summon
          </button>
        </div>
      }
    >
      <div className="crew-sheet" onClickCapture={(e) => holdLink(e, started && !leaving, () => setLeaving(true))}>
        {brain ? (
          <form className="crew-wish" onSubmit={dream}>
            <div className="field">
              <label htmlFor={`${id}-wish`}>Who do you need?</label>
              <textarea
                id={`${id}-wish`}
                className="input"
                rows={2}
                maxLength={400}
                value={wish}
                readOnly={dreaming}
                placeholder="Say it however you want"
                enterKeyHint="go"
                onChange={(e) => setWish(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) void dream(e)
                }}
              />
            </div>
            <ul className="crew-ideas" aria-label="Ideas to try">
              {WISHES.map((w) => (
                <li key={w}>
                  <button type="button" onClick={() => setWish(w)} disabled={dreaming}>
                    {w}
                  </button>
                </li>
              ))}
            </ul>
            {problem && (
              <p className="note bad" role="alert">
                {problem} You can also fill it in by hand below.
              </p>
            )}
            {/* aria-disabled while busy, so keyboard focus stays put. */}
            <button type="submit" className={ready ? 'btn' : 'btn main-action'} disabled={!wish.trim()} aria-disabled={dreaming}>
              {dreaming && <CircleNotch className="crew-spin" size={17} weight="bold" />}
              {dreaming ? 'Dreaming' : landed ? 'Dream up another' : 'Dream them up'}
            </button>
          </form>
        ) : (
          <p className="note">
            <span>
              No brain hooked up, so fill this in by hand. Or <a href={href('settings')}>add one in Settings</a> and it can dream people up for you.
            </span>
          </p>
        )}

        <span className="sr" role="status">
          {dreaming ? 'Dreaming someone up' : landed > 0 && `Meet ${hire.name}, ${hire.role}. Change anything you want, then summon.`}
        </span>

        <form id={`${id}-form`} onSubmit={summon} noValidate>
          <div ref={stage} className="crew-stagewrap">
            <Stage hire={hire} dreaming={dreaming} ready={ready} landed={landed} onShuffle={() => set({ face: newFace() })} />
          </div>
          <fieldset key={landed} className={landed ? 'crew-plain crew-fields crew-landed' : 'crew-plain crew-fields'} disabled={dreaming}>
            <legend className="sr">About them</legend>
            <div className="field">
              <label htmlFor={`${id}-name`}>Name</label>
              <input
                id={`${id}-name`}
                className="input"
                value={hire.name}
                maxLength={48}
                autoComplete="off"
                aria-invalid={!!errorFor('name')}
                aria-describedby={errorFor('name') ? `${id}-name-error` : undefined}
                onChange={(e) => set({ name: e.target.value })}
              />
              <FieldError id={`${id}-name-error`} text={errorFor('name')} />
            </div>
            <div className="crew-pair">
              <div className="field">
                <label htmlFor={`${id}-role`}>Job</label>
                <input
                  id={`${id}-role`}
                  className="input"
                  value={hire.role}
                  maxLength={60}
                  autoComplete="off"
                  aria-invalid={!!errorFor('role')}
                  aria-describedby={errorFor('role') ? `${id}-role-error` : undefined}
                  onChange={(e) => set({ role: e.target.value })}
                />
                <FieldError id={`${id}-role-error`} text={errorFor('role')} />
              </div>
              <div className="field">
                <label htmlFor={`${id}-team`}>Team</label>
                <select id={`${id}-team`} className="input" value={hire.team} onChange={(e) => set({ team: e.target.value as Team })}>
                  {TEAMS.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <MindFields id={id} value={hire} set={set} error={errorFor('brief')} />
          </fieldset>
        </form>
      </div>
    </Sheet>
  )
}

/* ---------- profile ---------- */

type Edits = Partial<Mind & Pick<Person, 'notes' | 'status'>>

function LetGo({ person }: { person: Person }) {
  const [step, setStep] = useState<'idle' | 'asking' | 'kept'>('idle')
  if (step !== 'asking')
    return (
      <button type="button" className="btn danger crew-letgo" autoFocus={step === 'kept'} onClick={() => setStep('asking')}>
        Let them go
      </button>
    )
  return (
    <div className="crew-confirm" role="group" aria-label={`Let ${person.name} go?`}>
      <strong>Let {person.name} go?</strong>
      <p>Your private chat with them gets deleted, and their tasks go back to nobody. You can't undo this.</p>
      <div>
        <button type="button" className="btn" autoFocus onClick={() => setStep('kept')}>
          Keep them
        </button>
        <button
          type="button"
          className="btn danger"
          onClick={() => {
            removePerson(person.id)
            closeSheet()
          }}
        >
          Yes, let them go
        </button>
      </div>
    </div>
  )
}

function Profile({ person }: { person: Person }) {
  const id = useId()
  const messages = useStore((s) => s.messages)
  const usage = useStore((s) => s.usage)
  const tasks = useStore((s) => s.tasks)
  // Only what you touched is kept here, so a status change from a live reply never gets saved over.
  const [edits, setEdits] = useState<Edits>({})
  const [said, setSaid] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [tried, setTried] = useState(false)

  const now = { ...person, ...edits }
  const dirty = (Object.keys(edits) as (keyof Edits)[]).some((k) => JSON.stringify(edits[k]) !== JSON.stringify(person[k]))
  const sent = messages.filter((m) => m.from === person.id && m.text && !m.streaming).length
  const cost = usage.reduce((sum, u) => (u.person === person.id ? sum + u.cost : sum), 0)
  const work = tasks.filter((t) => t.assignee === person.id && t.status !== 'done').sort((a, b) => Number(b.status === 'doing') - Number(a.status === 'doing'))

  const set = (patch: Edits) => {
    setSaid('')
    setLeaving(false)
    setEdits((e) => ({ ...e, ...patch }))
  }

  function save(e: FormEvent) {
    e.preventDefault()
    if (!dirty) return setSaid('Nothing to save yet.')
    if (!now.brief.trim()) {
      setTried(true)
      document.getElementById(`${id}-brief`)?.focus()
      return
    }
    updatePerson(person.id, edits.brief === undefined ? edits : { ...edits, brief: edits.brief.trim() })
    record('you', 'crew', `updated ${person.name}'s profile`)
    setEdits({})
    setTried(false)
    setLeaving(false)
    setSaid('Saved')
  }

  const close = () => (dirty && !leaving ? setLeaving(true) : closeSheet())

  return (
    <Sheet
      title="Profile"
      onClose={close}
      foot={
        <div className="crew-foot">
          <span role="status">{leaving ? "You haven't saved yet." : said}</span>
          {leaving && (
            <button type="button" className="btn danger" onClick={closeSheet}>
              Drop changes
            </button>
          )}
          {/* Never disabled: a half-typed trait only counts once you click away, and this click is that. */}
          <button type="submit" form={`${id}-form`} className={dirty ? 'btn main-action' : 'btn'}>
            Save
          </button>
        </div>
      }
    >
      <div className="crew-sheet" onClickCapture={(e) => holdLink(e, dirty && !leaving, () => setLeaving(true))}>
        <div className="crew-top">
          <Face seed={person.face} size={84} status={person.status} />
          <div>
            <h3>{person.name}</h3>
            <p>
              {person.role}, {person.team} team
            </p>
            <a className="btn" href={href('chat', `dm:${person.id}`)}>
              <ChatCircleDots size={18} /> Chat
            </a>
          </div>
        </div>

        <dl className="crew-facts">
          <div>
            <dt>Joined</dt>
            <dd>{new Date(person.joinedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</dd>
          </div>
          <div>
            <dt>Messages sent</dt>
            <dd>{count(sent)}</dd>
          </div>
          <div>
            <dt>AI cost</dt>
            <dd>{cents(cost)}</dd>
          </div>
        </dl>

        <section className="crew-work">
          <h3>Working on</h3>
          {work.length > 0 ? (
            <ul>
              {work.map((t) => (
                <li key={t.id}>
                  <span>{t.title}</span>
                  <span className="tag">{t.status === 'doing' ? 'Doing' : 'To do'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              Nothing right now. <a href={href('work')}>Give them a task</a>
            </p>
          )}
        </section>

        <form id={`${id}-form`} className="crew-fields" onSubmit={save} noValidate>
          <div className="field">
            <span className="label">Status</span>
            <Segmented label="Status" value={now.status} options={STATUSES} onChange={(status) => set({ status })} />
            <span className="hint">They still answer you when they're away.</span>
          </div>
          <MindFields id={id} value={now} set={set} error={tried && !now.brief.trim() ? NEEDED.brief : undefined}>
            <div className="field">
              <label htmlFor={`${id}-notes`}>Always remember</label>
              <textarea
                id={`${id}-notes`}
                className="input"
                rows={3}
                maxLength={2000}
                value={now.notes}
                placeholder="Like: We never ship on Fridays."
                aria-describedby={`${id}-notes-hint`}
                onChange={(e) => set({ notes: e.target.value })}
              />
              <span className="hint" id={`${id}-notes-hint`}>
                This gets sent with every message, so short is cheaper.
              </span>
            </div>
          </MindFields>
        </form>

        <LetGo person={person} />
      </div>
    </Sheet>
  )
}
