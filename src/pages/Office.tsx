import { useMemo, useState } from 'react'
import { ArrowRight, Plus } from '@phosphor-icons/react'
import { Face, STATUS_TEXT } from '../components/Face'
import { LineChart, Legend, StackChart, type Row } from '../components/Charts'
import { PageHead, Segmented } from '../components/ui'
import { ago, cents, change, count, money, short, useNow } from '../lib/format'
import { href } from '../lib/route'
import { PLANS } from '../lib/seed'
import { DAYS, personName, todaySoFar, useStore } from '../lib/store'
import type { Person, Task, Team } from '../lib/types'
import './office.css'

const TEAMS: Team[] = ['Build', 'Design', 'Growth', 'Support', 'Safety']
const PLAN_SERIES = PLANS.map((p) => ({ ...p }))
const USER_SERIES = [{ key: 'users', label: 'Users', color: 'var(--series-1)' }]

function Desk({ person, task }: { person: Person; task?: Task }) {
  return (
    <a className="desk" data-status={person.status} href={href('chat', `dm:${person.id}`)}>
      <span className="desk-top" aria-hidden="true">
        <span className="screen" />
        <span className="keys" />
        <span className="mug" />
      </span>
      <Face seed={person.face} size={54} status={person.status} />
      <strong>{person.name}</strong>
      <span className="desk-task">{task ? task.title : person.role}</span>
      <span className="sr">{STATUS_TEXT[person.status]}. Open chat.</span>
    </a>
  )
}

function Floor() {
  const people = useStore((s) => s.people)
  const tasks = useStore((s) => s.tasks)
  const teams = TEAMS.map((team) => ({ team, crew: people.filter((p) => p.team === team) })).filter((t) => t.crew.length)
  return (
    <section className="floor" aria-label="Office floor">
      {teams.map(({ team, crew }) => (
        <div className="room" key={team} style={{ flexGrow: crew.length }}>
          <h2>{team}</h2>
          <div className="desks">
            {crew.map((p) => (
              <Desk key={p.id} person={p} task={tasks.find((t) => t.assignee === p.id && t.status === 'doing')} />
            ))}
          </div>
        </div>
      ))}
      <a className="room spare" href={href('crew', 'new')}>
        <span className="spare-desk">
          <Plus size={22} weight="bold" />
        </span>
        <strong>Empty desk</strong>
        <span>Summon someone to fill it</span>
      </a>
    </section>
  )
}

function Numbers() {
  const live = useStore((s) => s.live)
  const usage = useStore((s) => s.usage)
  const moving = useStore((s) => s.settings.demoActivity)
  const spent = usage.reduce((a, u) => a + u.cost, 0)
  const monthAgo = DAYS[DAYS.length - 31]
  const grew = change(live.users, monthAgo.users)
  return (
    <dl className="numbers card">
      <div>
        <dt>
          Users <span className="tag">Demo</span>
        </dt>
        <dd>{count(live.users)}</dd>
        {grew && <span>{grew.text} in 30 days</span>}
      </div>
      <div>
        <dt>
          Online now <span className="tag">Demo</span>
        </dt>
        <dd>{count(live.online)}</dd>
        <span>{moving ? 'moves every few seconds' : 'paused in Settings'}</span>
      </div>
      <div>
        <dt>
          Earned today <span className="tag">Demo</span>
        </dt>
        <dd>{money(live.revenueToday)}</dd>
        <span>{money(DAYS[DAYS.length - 2].starter + DAYS[DAYS.length - 2].team + DAYS[DAYS.length - 2].studio)} yesterday</span>
      </div>
      <div>
        <dt>AI bill so far</dt>
        <dd>{cents(spent)}</dd>
        <span>{usage.length ? `real money, ${count(usage.length)} ${usage.length === 1 ? 'call' : 'calls'}` : 'real money, none spent yet'}</span>
      </div>
    </dl>
  )
}

function Latest() {
  const log = useStore((s) => s.log)
  const now = useNow()
  return (
    <section className="card latest">
      <div className="cardhead">
        <h2>Just happened</h2>
        <a className="more" href={href('blackbox')}>
          Open blackbox <ArrowRight size={15} weight="bold" />
        </a>
      </div>
      <ol>
        {log.slice(0, 7).map((e) => (
          <li key={e.id}>
            <p>
              <strong>{personName(e.actor)}</strong> {e.text} {e.demo && <span className="tag">Demo</span>}
            </p>
            <time dateTime={new Date(e.at).toISOString()}>{ago(e.at, now)}</time>
          </li>
        ))}
      </ol>
    </section>
  )
}

const RANGES = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '180', label: '6 months' },
] as const

export function Office() {
  const [range, setRange] = useState<'30' | '90' | '180'>('30')
  const users = useStore((s) => s.live.users)
  const earned = useStore((s) => s.live.revenueToday)
  const rows: Row[] = useMemo(() => {
    const list = DAYS.slice(-Number(range))
    // Today isn't over, so its bar only shows what's come in so far.
    list[list.length - 1] = { ...list[list.length - 1], ...todaySoFar(earned), users }
    return list.map((d) => ({ at: d.at, values: { users: d.users, starter: d.starter, team: d.team, studio: d.studio } }))
  }, [range, users, earned])
  const busy = useStore((s) => s.people.filter((p) => p.status === 'busy').length)
  const total = useStore((s) => s.people.length)

  return (
    <>
      <PageHead
        title="The office"
        actions={
          <a className="btn main-action" href={href('crew', 'new')}>
            <Plus size={17} weight="bold" /> Summon someone
          </a>
        }
      >
        {total === 0 ? 'Nobody works here yet.' : `${total} ${total === 1 ? 'person' : 'people'} on the team, ${busy} working right now. Tap a desk to talk.`}
      </PageHead>

      <Floor />
      <Numbers />

      <div className="office-filter">
        <h2>How it's going</h2>
        <span className="tag">Demo numbers</span>
        <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
      </div>
      <div className="office-grid">
        <section className="card">
          <div className="cardhead">
            <h2>Total users</h2>
          </div>
          <LineChart rows={rows} series={USER_SERIES} format={short} label="Total users per day" />
        </section>
        <section className="card">
          <div className="cardhead">
            <h2>Money in, by plan</h2>
            <Legend series={PLAN_SERIES} />
          </div>
          <StackChart rows={rows} series={PLAN_SERIES} format={money} label="Money earned per day by plan" />
        </section>
        <Latest />
      </div>
    </>
  )
}
