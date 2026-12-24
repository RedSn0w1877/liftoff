import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Broom, IdentificationCard, Plugs, Stop, User, UsersThree, WarningCircle } from '@phosphor-icons/react'
import { Face, STATUS_TEXT } from '../components/Face'
import { Empty } from '../components/ui'
import { brainReady, replyFrom, send, stopReply, whoAnswers } from '../lib/brain'
import { clock, day, useNow } from '../lib/format'
import { href } from '../lib/route'
import { startOfDay } from '../lib/seed'
import { clearThread, removeMessage, useStore } from '../lib/store'
import type { Message, Person, Team, Thread } from '../lib/types'
import './chat.css'

const ROOM = 'room:all'
const STOPPED = 'You stopped this reply.' // Same words brain.ts uses. Not a real failure, so it isn't shown in red.
const GROUP_GAP = 10 * 60_000

const OPENERS: Record<Team | 'room', string[]> = {
  Build: ['What should we fix first this week?', 'Explain what an API is with a plain example.', 'Help me break a big feature into small steps.'],
  Design: ['Help me plan a simple settings screen.', 'What makes a signup form feel easy?', 'What would you cut from a busy dashboard?'],
  Growth: ['Give me one tiny experiment to try this week.', 'How do we get our first 100 fans?', 'What one number should I watch?'],
  Support: ['Help me answer an angry email.', 'What help page should we write first?', 'How do I say no to a refund nicely?'],
  Safety: ['Help me write three simple forum rules.', 'How do you tell spam from a real post?', 'When should we warn someone instead of removing a post?'],
  room: ['What is everyone working on?', '@everyone pitch me one idea, one line each.', 'What should we get done this week?'],
}

/** Unsent text per thread. Lives outside React so a quick trip to another page doesn't lose it. */
const drafts = new Map<string, string>()

function media(query: string) {
  const mq = matchMedia(query)
  return {
    subscribe: (l: () => void) => {
      mq.addEventListener('change', l)
      return () => mq.removeEventListener('change', l)
    },
    get: () => mq.matches,
  }
}
const PHONE = media('(max-width: 860px)')
const TOUCH = media('(pointer: coarse)')

const first = (name: string) => name.split(' ')[0]

function dayLabel(at: number, now: number) {
  const today = startOfDay(now)
  if (at >= today) return 'Today'
  if (at >= startOfDay(today - 1)) return 'Yesterday'
  return new Date(at).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
}

function Stack({ people }: { people: Person[] }) {
  if (!people.length) {
    return (
      <span className="chat-nobody">
        <UsersThree size={22} />
      </span>
    )
  }
  return (
    <span className="chat-stack">
      {people.slice(0, 3).map((p) => (
        <Face key={p.id} seed={p.face} size={24} />
      ))}
    </span>
  )
}

/* ---------- thread list ---------- */

function preview(thread: Thread, last: Message | undefined, people: Person[], person?: Person) {
  if (!last) return thread.kind === 'room' ? 'Talk to the whole team' : (person?.role ?? 'Say hi')
  const who = last.from === 'you' ? 'You' : first(people.find((p) => p.id === last.from)?.name ?? last.from)
  if (last.streaming) return `${who} is typing`
  if (!last.text) return last.error === STOPPED ? 'You stopped the reply' : "The reply didn't come through"
  return last.from === 'you' || thread.kind === 'room' ? `${who}: ${last.text}` : last.text
}

function ThreadList({ current }: { current: string | null }) {
  const threads = useStore((s) => s.threads)
  const people = useStore((s) => s.people)
  const messages = useStore((s) => s.messages)
  const now = useNow()

  const last = useMemo(() => new Map(messages.map((m) => [m.threadId, m])), [messages])
  const sorted = useMemo(() => {
    const at = (t: Thread) => last.get(t.id)?.at ?? 0
    return [...threads].sort((a, b) => Number(b.kind === 'room') - Number(a.kind === 'room') || at(b) - at(a))
  }, [threads, last])

  return (
    <nav className="chat-list" aria-label="Chats">
      <h1>Chat</h1>
      <ul>
        {sorted.map((t) => {
          const person = t.kind === 'dm' ? people.find((p) => p.id === t.members[0]) : undefined
          const m = last.get(t.id)
          return (
            <li key={t.id}>
              <a className="chat-row" href={href('chat', t.id)} aria-current={t.id === current ? 'page' : undefined}>
                <span className="chat-pic">
                  {person ? <Face seed={person.face} size={42} status={person.status} /> : <Stack people={people.filter((p) => t.members.includes(p.id))} />}
                </span>
                <span className="chat-row-text">
                  <strong>{t.title}</strong>
                  {person && <span className="sr">{STATUS_TEXT[person.status]}</span>}
                  {m && <time dateTime={new Date(m.at).toISOString()}>{m.at >= startOfDay(now) ? clock(m.at) : day(m.at)}</time>}
                  <span className="chat-preview">{preview(t, m, people, person)}</span>
                </span>
              </a>
            </li>
          )
        })}
      </ul>
      {people.length === 0 && (
        <p className="chat-alone">
          Nobody works here yet. <a href={href('crew', 'new')}>Summon someone</a>
        </p>
      )}
    </nav>
  )
}

/* ---------- messages ---------- */

interface BubbleProps {
  message: Message
  /** null when this person was let go and can't answer again. */
  retryAs: string | null
  locked: boolean
  onRetry: (messageId: string, personId: string) => void
}

const Bubble = memo(function Bubble({ message: m, retryAs, locked, onRetry }: BubbleProps) {
  return (
    <>
      {m.text && <p className="chat-bubble">{m.text}</p>}
      {m.streaming && !m.text && (
        <p className="chat-bubble chat-typing">
          <i />
          <i />
          <i />
          <span className="sr">Typing</span>
        </p>
      )}
      {m.error && (
        <div className="chat-fail" data-stopped={m.error === STOPPED || undefined}>
          {m.error !== STOPPED && <WarningCircle size={18} weight="fill" />}
          <span>{m.error}</span>
          {retryAs && (
            <button type="button" className="btn" disabled={locked} onClick={() => onRetry(m.id, retryAs)}>
              Try again
            </button>
          )}
        </div>
      )}
    </>
  )
})

interface Group {
  from: string
  newDay: boolean
  items: Message[]
}

function groupUp(messages: Message[]): Group[] {
  const out: Group[] = []
  let prev: Message | undefined
  for (const m of messages) {
    const newDay = !prev || startOfDay(prev.at) !== startOfDay(m.at)
    if (newDay || prev!.from !== m.from || m.at - prev!.at > GROUP_GAP) out.push({ from: m.from, newDay, items: [m] })
    else out[out.length - 1].items.push(m)
    prev = m
  }
  return out
}

interface LogProps {
  messages: Message[]
  inRoom: boolean
  people: Person[]
  locked: boolean
  onRetry: BubbleProps['onRetry']
}

function Log({ messages, inRoom, people, locked, onRetry }: LogProps) {
  const now = useNow()
  const groups = useMemo(() => groupUp(messages), [messages])
  return (
    <ol className="chat-log">
      {groups.map(({ from, newDay, items }) => {
        const mine = from === 'you'
        const person = people.find((p) => p.id === from)
        const end = items[items.length - 1]
        return (
          <li key={items[0].id}>
            {newDay && <p className="chat-day">{dayLabel(items[0].at, now)}</p>}
            <div className="chat-group" data-mine={mine || undefined}>
              {inRoom &&
                !mine &&
                (person ? (
                  <Face seed={person.face} size={34} />
                ) : (
                  <span className="chat-nobody">
                    <User size={19} />
                  </span>
                ))}
              <div className="chat-said">
                {inRoom && !mine ? (
                  <p className="chat-who">
                    <strong>{person?.name ?? from}</strong> {person?.role ?? 'Not on the team anymore'}
                  </p>
                ) : (
                  <span className="sr">{mine ? 'You' : (person?.name ?? from)}</span>
                )}
                {items.map((m) => (
                  <Bubble key={m.id} message={m} retryAs={person?.id ?? null} locked={locked} onRetry={onRetry} />
                ))}
                {!end.streaming && (
                  <time className="chat-time" dateTime={new Date(end.at).toISOString()}>
                    {clock(end.at)}
                  </time>
                )}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function Hello({ person, members, onPick }: { person?: Person; members: Person[]; onPick: (text: string) => void }) {
  return (
    <div className="chat-hello">
      {person ? <Face seed={person.face} size={88} status={person.status} /> : <Stack people={members} />}
      <h3>{person ? person.name : 'The whole team is in here'}</h3>
      {person && <p>{person.role}</p>}
      <p className="chat-brief">{person ? person.brief : 'Ask anything. Say a name to pick who answers, or the last person who talked will.'}</p>
      <ul aria-label="Ideas to start with">
        {OPENERS[person?.team ?? 'room'].map((line) => (
          <li key={line}>
            <button type="button" onClick={() => onPick(line)}>
              {line}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------- one conversation ---------- */

function Conversation({ thread, phone, focusFirst }: { thread: Thread; phone: boolean; focusFirst: boolean }) {
  const all = useStore((s) => s.messages)
  const people = useStore((s) => s.people)
  useStore((s) => s.settings) // brainReady() reads settings, so re-render when they change.
  const ready = brainReady()
  const touch = useSyncExternalStore(TOUCH.subscribe, TOUCH.get)

  const [text, setText] = useState(() => drafts.get(thread.id) ?? '')
  const [asking, setAsking] = useState(false)
  const [away, setAway] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const clearBtn = useRef<HTMLButtonElement>(null)
  /** Where to put the cursor after we change the text ourselves. */
  const caret = useRef<number | null>(null)
  const pinned = useRef(true)
  const lastTop = useRef(0)

  const inRoom = thread.kind === 'room'
  const messages = useMemo(() => all.filter((m) => m.threadId === thread.id), [all, thread.id])
  const members = people.filter((p) => thread.members.includes(p.id))
  const person = inRoom ? undefined : members[0]
  const empty = messages.length === 0
  const replying = messages.filter((m) => m.streaming)
  const canSend = ready && !replying.length && members.length > 0 && text.trim() !== ''
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? id

  /* Stay glued to the bottom while pinned, whatever grew: a new message, streaming text, or the text box. */
  useLayoutEffect(() => {
    const el = scroller.current!
    pinned.current = true
    if (empty) return
    const stick = () => {
      if (pinned.current) el.scrollTop = el.scrollHeight
    }
    stick()
    const ro = new ResizeObserver(stick)
    ro.observe(el)
    ro.observe(inner.current!)
    return () => ro.disconnect()
  }, [empty])

  const onScroll = () => {
    const el = scroller.current!
    // Only a real scroll up lets go. Text growing under us can look like "far from the bottom" for a moment.
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 48) pinned.current = true
    else if (el.scrollTop < lastTop.current) pinned.current = false
    lastTop.current = el.scrollTop
    setAway(!pinned.current)
  }

  const jump = useCallback(() => {
    const el = scroller.current!
    pinned.current = true
    setAway(false)
    el.scrollTop = el.scrollHeight
  }, [])

  useEffect(() => {
    if (focusFirst && !TOUCH.get()) box.current?.focus({ preventScroll: true })
    // Only when the thread opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useLayoutEffect(() => {
    const el = box.current!
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
    if (caret.current !== null) {
      el.focus()
      el.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  }, [text])

  const write = (t: string) => {
    if (t) drafts.set(thread.id, t)
    else drafts.delete(thread.id)
    setText(t)
  }

  const fill = (line: string) => {
    if (line === text) return box.current?.focus()
    caret.current = line.length
    write(line)
  }

  const insert = (word: string) => {
    const { selectionStart, selectionEnd } = box.current!
    const before = text.slice(0, selectionStart)
    const add = `${before && !/\s$/.test(before) ? ' ' : ''}@${word} `
    caret.current = before.length + add.length
    write(before + add + text.slice(selectionEnd).replace(/^ /, ''))
  }

  const refocus = () => {
    if (!touch) box.current?.focus()
  }

  const submit = () => {
    if (!canSend) return
    void send(thread.id, text)
    write('')
    refocus()
    jump()
  }

  const onKey = (e: KeyboardEvent) => {
    // keyCode 229 covers Safari, which ends composition just before this event.
    if (e.key !== 'Enter' || e.shiftKey || touch || e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    submit()
  }

  const stop = () => {
    replying.forEach((m) => stopReply(m.id))
    refocus()
  }

  const retry = useCallback(
    (messageId: string, personId: string) => {
      removeMessage(messageId)
      void replyFrom(personId, thread.id)
      jump()
      if (!touch) box.current?.focus()
    },
    [thread.id, jump, touch],
  )

  const closeAsk = () => {
    setAsking(false)
    clearBtn.current?.focus()
  }
  const clear = () => {
    replying.forEach((m) => stopReply(m.id))
    clearThread(thread.id)
    setAsking(false)
    setAway(false)
    refocus()
  }

  const answering = inRoom && text.trim() ? whoAnswers(text, thread.members) : []
  const hint = inRoom
    ? !answering.length
      ? 'Say a name to pick who answers.'
      : answering.length > 1 && answering.length === members.length
        ? 'Everyone will answer, one at a time.'
        : `${answering.map((id) => first(nameOf(id))).join(', ')} will answer.`
    : touch
      ? null
      : 'Enter sends. Shift + Enter makes a new line.'

  const newest = messages[messages.length - 1]
  const spoken =
    !newest || newest.from === 'you'
      ? ''
      : newest.streaming
        ? `${nameOf(newest.from)} is typing`
        : `${nameOf(newest.from)}: ${newest.text} ${newest.error ?? ''}`

  const Title = phone ? 'h1' : 'h2'
  const working = members.filter((p) => p.status === 'busy').length

  return (
    <section className="chat-talk" aria-label={`Chat with ${thread.title}`}>
      <header className="chat-head">
        {phone && (
          <a className="iconbtn" href={href('chat')} aria-label="Back to all chats">
            <ArrowLeft size={21} />
          </a>
        )}
        {person ? <Face seed={person.face} size={40} status={person.status} /> : <Stack people={members} />}
        <div className="chat-title">
          <Title>{thread.title}</Title>
          <p>
            {person ? (
              <>
                <span>{person.role}</span>
                <span className="chat-status" data-status={person.status}>
                  {STATUS_TEXT[person.status]}
                </span>
              </>
            ) : (
              <span>
                {members.length} {members.length === 1 ? 'person' : 'people'}, {working} working
              </span>
            )}
          </p>
        </div>
        {person && (
          <a className="btn quiet chat-act" title="Profile" href={href('crew', person.id)}>
            <IdentificationCard size={20} />
            <span>Profile</span>
          </a>
        )}
        <button ref={clearBtn} type="button" className="btn quiet chat-act" title="Clear chat" disabled={empty} aria-expanded={asking} onClick={() => setAsking(!asking)}>
          <Broom size={20} />
          <span>Clear chat</span>
        </button>
      </header>

      {asking && !empty && (
        <div className="chat-ask" role="group" aria-label="Clear this chat?" onKeyDown={(e) => e.key === 'Escape' && closeAsk()}>
          <p>Clear this whole chat? You can't undo it.</p>
          <button type="button" className="btn" autoFocus onClick={closeAsk}>
            Keep it
          </button>
          <button type="button" className="btn danger" onClick={clear}>
            Clear it
          </button>
        </div>
      )}

      <div className="chat-view">
        <div className="chat-scroll" ref={scroller} onScroll={onScroll} tabIndex={0} role="region" aria-label="Messages">
          <div className="chat-inner" ref={inner}>
            {!empty ? (
              <Log messages={messages} inRoom={inRoom} people={people} locked={!ready || replying.length > 0} onRetry={retry} />
            ) : members.length ? (
              <Hello person={person} members={members} onPick={fill} />
            ) : (
              <Empty
                title="Nobody's in here"
                action={
                  <a className="btn main-action" href={href('crew', 'new')}>
                    Summon someone
                  </a>
                }
              >
                Add a person to the team and they'll show up in this chat.
              </Empty>
            )}
          </div>
        </div>
        {away && !empty && (
          <button
            type="button"
            className="btn chat-jump"
            onClick={() => {
              jump()
              scroller.current?.focus({ preventScroll: true })
            }}
          >
            <ArrowDown size={16} weight="bold" /> Jump to latest
          </button>
        )}
        <p className="sr" aria-live="polite">
          {spoken}
        </p>
      </div>

      <form
        className="chat-compose"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {!ready && (
          <div className="note">
            <Plugs size={20} />
            <p>
              {person ? `${first(person.name)}'s brain isn't` : "Their brains aren't"} hooked up yet. <a href={href('settings')}>Hook it up in Settings</a> to chat.
            </p>
          </div>
        )}
        {inRoom && members.length > 0 && (
          <ul className="chat-names" aria-label="Pick who answers">
            {members.map((p) => (
              <li key={p.id}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(first(p.name))}>
                  <Face seed={p.face} size={22} />
                  <span>{first(p.name)}</span>
                </button>
              </li>
            ))}
            {members.length > 1 && (
              <li>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert('everyone')}>
                  <UsersThree size={20} />
                  <span>Everyone</span>
                </button>
              </li>
            )}
          </ul>
        )}
        <div className="chat-box">
          <textarea
            ref={box}
            rows={1}
            value={text}
            aria-label={`Message ${thread.title}`}
            aria-describedby={hint ? 'chat-hint' : undefined}
            placeholder={inRoom ? 'Message everyone' : `Message ${first(thread.title)}`}
            enterKeyHint={touch ? 'enter' : 'send'}
            onChange={(e) => write(e.target.value)}
            onKeyDown={onKey}
          />
          {/* Not taking focus on press keeps the phone keyboard open. Keys stop a late tap on Stop from landing on Send. */}
          {replying.length ? (
            <button key="stop" type="button" className="btn" onMouseDown={(e) => e.preventDefault()} onClick={stop}>
              <Stop size={16} weight="fill" /> Stop
            </button>
          ) : (
            <button key="send" type="submit" className="btn main-action chat-send" disabled={!canSend} aria-label="Send" onMouseDown={(e) => e.preventDefault()}>
              <ArrowUp size={20} weight="bold" />
            </button>
          )}
        </div>
        {hint && (
          <p className="chat-hint" id="chat-hint">
            {hint}
          </p>
        )}
      </form>
    </section>
  )
}

export function Chat({ arg }: { arg: string | null }) {
  const phone = useSyncExternalStore(PHONE.subscribe, PHONE.get)
  const id = arg ?? (phone ? null : ROOM)
  const thread = useStore((s) => s.threads.find((t) => t.id === id))

  return (
    <div className="chat" data-view={!phone ? 'both' : id ? 'talk' : 'list'}>
      {(!phone || !id) && <ThreadList current={id} />}
      {thread ? (
        <Conversation key={thread.id} thread={thread} phone={phone} focusFirst={arg !== null} />
      ) : (
        id && (
          <section className="chat-talk chat-gone">
            <Empty
              title="This chat is gone"
              action={
                <a className="btn" href={phone ? href('chat') : href('chat', ROOM)}>
                  {phone ? 'See all chats' : 'Open Everyone'}
                </a>
              }
            >
              That person might not be on the team anymore.
            </Empty>
          </section>
        )
      )}
    </div>
  )
}
