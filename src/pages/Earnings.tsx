import { useMemo, useState, type CSSProperties } from 'react'
import { UserMinus, UserPlus } from '@phosphor-icons/react'
import { ChartTable, Legend, StackChart, type Row } from '../components/Charts'
import { Face } from '../components/Face'
import { Empty, PageHead, Segmented } from '../components/ui'
import { brainReady } from '../lib/brain'
import { ago, cents, change, count, day, money, useNow } from '../lib/format'
import { href } from '../lib/route'
import { PLANS, type Day } from '../lib/seed'
import { DAYS, personName, todaySoFar, useStore } from '../lib/store'
import './earnings.css'

type Range = '30' | '90' | '180'
type PlanKey = (typeof PLANS)[number]['key']
type MoneyDay = Pick<Day, 'at' | PlanKey>

const RANGES = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '180', label: '6 months' },
] as const
const VIEWS = [
  { value: 'chart', label: 'Chart' },
  { value: 'table', label: 'Table' },
] as const
const PLAN_SERIES = PLANS.map((p) => ({ ...p }))
const TABLE_SERIES = [...PLAN_SERIES, { key: 'total', label: 'Total', color: '' }]

const rangeLabel = (r: Range) => RANGES.find((x) => x.value === r)!.label
const earned = (d: MoneyDay) => d.starter + d.team + d.studio
const sum = <T,>(list: T[], pick: (t: T) => number) => list.reduce((a, t) => a + pick(t), 0)
const callWord = (n: number) => `${count(n)} ${n === 1 ? 'call' : 'calls'}`

/** Groups of 7 counted back from today, so only the oldest one can come up short. */
function byWeek(days: MoneyDay[]) {
  const weeks: MoneyDay[][] = []
  for (let end = days.length; end > 0; end -= 7) weeks.unshift(days.slice(Math.max(0, end - 7), end))
  return weeks
}

function summarize(range: Range, soFar: number) {
  const n = Number(range)
  const start = DAYS.length - n
  const full = DAYS.slice(start, -1)
  // Compare full days with full days. Half of today would drag the change down every morning.
  const before = start >= full.length ? DAYS.slice(start - full.length, start) : null
  const days: MoneyDay[] = [...full, todaySoFar(soFar)]
  const total = sum(days, earned)
  const groups = range === '30' ? days.map((d) => [d]) : byWeek(days)
  const rows: Row[] = groups.map((g) => ({
    at: g[0].at,
    values: {
      starter: sum(g, (d) => d.starter),
      team: sum(g, (d) => d.team),
      studio: sum(g, (d) => d.studio),
      total: sum(g, earned),
    },
  }))
  return {
    total,
    rows,
    oldestLength: groups[0].length,
    fullDays: full.length,
    change: before && change(sum(full, earned), sum(before, earned)),
    plans: PLANS.map((p) => {
      const amount = sum(days, (d) => d[p.key])
      return {
        ...p,
        amount,
        share: total ? amount / total : 0,
        change: before && change(sum(full, (d) => d[p.key]), sum(before, (d) => d[p.key])),
      }
    }),
    best: full.reduce((a, d) => (earned(d) > earned(a) ? d : a)),
    average: sum(full, earned) / full.length,
    refunds: sum(full, (d) => d.refunds),
  }
}
type Summary = ReturnType<typeof summarize>

const changeWord = (c: { text: string; up: boolean }) => (c.text === '0%' ? 'same' : c.up ? 'more' : 'less')
/** "12% more", "5% less" or "Same". The word carries the direction, so the sign goes. */
const changeText = (c: { text: string; up: boolean }) => (c.text === '0%' ? 'Same' : `${c.text.replace(/^[+-]/, '')} ${changeWord(c)}`)

function Hero({ data, range, soFar }: { data: Summary; range: Range; soFar: number }) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const weekly = range !== '30'
  const mark = view === 'chart' ? 'bar' : 'row'
  const c = data.change
  const word = c && changeWord(c)
  return (
    <section className="card earnings-hero">
      <div className="earnings-total">
        <h2>Total earned</h2>
        <strong className="earnings-figure">{money(data.total)}</strong>
        <p>{money(soFar)} of that came in today.</p>
        {c ? (
          <p>
            <span className={`tag ${word === 'more' ? 'good' : word === 'less' ? 'bad' : ''}`}>
              {changeText(c)}
            </span>{' '}
            {word === 'same' ? 'as' : 'than'} the {data.fullDays} days before. Today isn't over, so it's not in that.
          </p>
        ) : (
          <p>No change to show here. The demo only goes back 6 months, so there's nothing older to compare with.</p>
        )}
      </div>

      <div className="earnings-view">
        <div className="cardhead">
          <h2>{weekly ? 'Money by plan, in weeks' : 'Money by plan, each day'}</h2>
          <Segmented label="Show as" value={view} options={VIEWS} onChange={setView} />
        </div>
        {view === 'chart' ? (
          <StackChart
            unit={weekly ? 'week' : 'day'}
            rows={data.rows}
            series={PLAN_SERIES}
            format={money}
            height={280}
            label={weekly ? 'Money earned per week by plan. Each date is the first day of a week' : 'Money earned per day by plan'}
          />
        ) : (
          <ChartTable unit={weekly ? 'week' : 'day'} rows={data.rows} series={TABLE_SERIES} format={money} />
        )}
        <div className="earnings-key">
          {view === 'chart' && <Legend series={PLAN_SERIES} />}
          <p>
            {weekly
              ? `Each ${mark} is a week, dated by its first day. The oldest only has ${data.oldestLength} days, and the newest is still going.`
              : `The newest ${mark} is today so far.`}
          </p>
        </div>
      </div>

      <p className="earnings-facts">
        <span>
          Best day was <strong>{day(data.best.at)}</strong> with <strong>{money(earned(data.best))}</strong>.
        </span>{' '}
        <span>
          An average day made <strong>{money(data.average)}</strong>.
        </span>{' '}
        <span>
          {data.refunds ? (
            <>
              <strong>{money(data.refunds)}</strong> went back as refunds, and the total doesn't subtract that.
            </>
          ) : (
            'No refunds.'
          )}
        </span>{' '}
        <span>These skip today.</span>
      </p>
    </section>
  )
}

function Plans({ data, range }: { data: Summary; range: Range }) {
  const top = data.plans.reduce((a, p) => (p.amount > a.amount ? p : a))
  const pct = (n: number) => `${Math.round(n * 100)}%`
  return (
    <section className="card">
      <div className="cardhead">
        <div>
          <h2>{top.label} earns the most</h2>
          <p>
            {pct(top.share)} of the money in the last {rangeLabel(range)}.
          </p>
        </div>
      </div>
      <div className="earnings-split" role="img" aria-label={data.plans.map((p) => `${p.label} ${pct(p.share)}`).join(', ')}>
        {data.plans.map((p) => (
          <span key={p.key} style={{ flexGrow: p.share, background: p.color }} />
        ))}
      </div>
      <table className="table earnings-plans">
        <thead>
          <tr>
            <th scope="col">Plan</th>
            <th scope="col" className="r">
              Earned
            </th>
            <th scope="col" className="r">
              Share
            </th>
            {data.change && (
              <th scope="col" className="r">
                Change
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {data.plans.map((p) => (
            <tr key={p.key}>
              <th scope="row">
                <i className="swatch" style={{ background: p.color }} />
                {p.label}
              </th>
              <td className="r">{money(p.amount)}</td>
              <td className="r">{pct(p.share)}</td>
              {data.change && <td className="r">{p.change ? changeText(p.change) : 'New'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {data.change && <p className="earnings-small">Change is against the {data.fullDays} days before, without today.</p>}
    </section>
  )
}

function Payments() {
  const log = useStore((s) => s.log)
  const demoOn = useStore((s) => s.settings.demoActivity)
  const now = useNow()
  const paid = useMemo(() => log.filter((e) => e.kind === 'money').slice(0, 8), [log])
  return (
    <section className="card">
      <div className="cardhead">
        <h2>Recent payments and upgrades</h2>
      </div>
      {paid.length ? (
        <ol className="earnings-paid">
          {paid.map((e) => (
            <li key={e.id}>
              <p>
                <strong>{personName(e.actor)}</strong> {e.text}
              </p>
              <time dateTime={new Date(e.at).toISOString()}>{ago(e.at, now)}</time>
            </li>
          ))}
        </ol>
      ) : (
        <Empty
          title="No payments to show"
          action={
            !demoOn && (
              <a className="btn" href={href('settings')}>
                Open Settings
              </a>
            )
          }
        >
          {demoOn ? 'Hang on a minute, demo ones show up on their own.' : 'Demo activity is off. Turn it on in Settings to see some.'}
        </Empty>
      )}
    </section>
  )
}

interface BillRow {
  id: string
  name: string
  face: number | null
  cost: number
  calls: number
}

function Bill({ range }: { range: Range }) {
  const usage = useStore((s) => s.usage)
  const people = useStore((s) => s.people)
  useStore((s) => s.settings) // brainReady() isn't reactive by itself
  const since = DAYS[DAYS.length - Number(range)].at

  const { rows, cost, calls } = useMemo(() => {
    const map = new Map<string, BillRow>()
    const inRange = usage.filter((u) => u.at >= since)
    for (const u of inRange) {
      const p = people.find((x) => x.id === u.person)
      // Summoning is billed to "system". Anyone else we can't find has been let go.
      const id = p || u.person === 'system' ? u.person : 'gone'
      const row = map.get(id) ?? { id, name: p?.name ?? (id === 'system' ? 'Summoning people' : 'People who left'), face: p?.face ?? null, cost: 0, calls: 0 }
      map.set(id, { ...row, cost: row.cost + u.cost, calls: row.calls + 1 })
    }
    return { rows: [...map.values()].sort((a, b) => b.cost - a.cost), cost: sum(inRange, (u) => u.cost), calls: inRange.length }
  }, [usage, people, since])
  const allTime = useMemo(() => sum(usage, (u) => u.cost), [usage])
  const most = rows[0]?.cost || 1

  return (
    <section className="earnings-real" aria-labelledby="earnings-bill">
      <div className="earnings-realhead">
        <h2 id="earnings-bill">Real money: your AI bill</h2>
        <span className="tag">Estimate</span>
      </div>
      <div className="card">
        {calls === 0 ? (
          usage.length ? (
            <Empty
              title={`Nothing in the last ${rangeLabel(range)}`}
              action={
                <a className="btn" href={href('chat')}>
                  Open chat
                </a>
              }
            >
              Before that you spent {cents(allTime)} in all.
            </Empty>
          ) : brainReady() ? (
            <Empty
              title="You haven't spent anything yet"
              action={
                <a className="btn main-action" href={href('chat')}>
                  Message someone
                </a>
              }
            >
              Each reply costs a tiny bit. Who spent what shows up here.
            </Empty>
          ) : (
            <Empty
              title="You haven't spent anything yet"
              action={
                <a className="btn main-action" href={href('settings')}>
                  Hook up a brain
                </a>
              }
            >
              Add your server link and passcode in Settings, then chat with someone. The cost shows up here.
            </Empty>
          )
        ) : (
          <div className="earnings-bill">
            <div>
              <strong className="earnings-spent">{cents(cost)}</strong>
              <p>
                {callWord(calls)} in the last {rangeLabel(range)}
              </p>
              <p className="earnings-small">
                This one isn't demo. It's our math from how much got sent and Claude's prices, so your real bill could be a bit different.
              </p>
            </div>
            <ul className="earnings-people">
              {rows.map((r) => (
                <li key={r.id}>
                  {r.face !== null ? (
                    <Face seed={r.face} size={36} />
                  ) : (
                    <span className="earnings-other">{r.id === 'system' ? <UserPlus size={18} /> : <UserMinus size={18} />}</span>
                  )}
                  <span className="earnings-name">{r.name}</span>
                  <span className="earnings-bar" style={{ '--part': r.cost / most } as CSSProperties}>
                    <i />
                    <span>
                      <strong>{cents(r.cost)}</strong> {callWord(r.calls)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

export function Earnings() {
  const [range, setRange] = useState<Range>('30')
  const soFar = useStore((s) => s.live.revenueToday)
  const data = useMemo(() => summarize(range, soFar), [range, soFar])

  return (
    <div className="earnings">
      <PageHead
        title="Earnings"
        actions={
          <>
            <span className="tag">Demo numbers</span>
            <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
          </>
        }
      >
        Made-up money from made-up customers. Only the AI bill at the bottom is real.
      </PageHead>
      <Hero data={data} range={range} soFar={soFar} />
      <div className="earnings-grid">
        <Plans data={data} range={range} />
        <Payments />
      </div>
      <Bill range={range} />
    </div>
  )
}
