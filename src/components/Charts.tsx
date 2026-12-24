import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { day } from '../lib/format'

export interface Series {
  key: string
  label: string
  color: string
}
export interface Row {
  at: number
  values: Record<string, number>
}

interface Props {
  rows: Row[]
  series: Series[]
  format: (n: number) => string
  /** Says what the chart shows, for screen readers. */
  label: string
  height?: number
  /** What one row covers. Weekly rows are dated by their first day. */
  unit?: 'day' | 'week'
}

const PAD = { top: 12, right: 8, bottom: 26, left: 48 }

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** Round tick values that cover lo..hi. */
function ticks(lo: number, hi: number, want = 4) {
  const span = hi - lo || 1
  const raw = span / want
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  const start = Math.floor(lo / step)
  const end = Math.ceil(hi / step)
  for (let i = start; i <= end; i++) out.push(i * step)
  return out
}

/** Everything both chart types share: size, hover, arrow keys, tooltip, axes. */
function Frame({
  rows,
  series,
  format,
  label,
  height = 240,
  unit = 'day',
  marks,
  scale,
  slots,
  total,
}: Props & {
  scale: number[]
  slots: boolean
  total?: boolean
  marks: (g: { x: (i: number) => number; y: (v: number) => number; step: number; active: number | null; base: number }) => ReactNode
}) {
  const [ref, width] = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const n = rows.length
  const innerW = Math.max(0, width - PAD.left - PAD.right)
  const innerH = height - PAD.top - PAD.bottom
  const step = slots ? innerW / Math.max(1, n) : innerW / Math.max(1, n - 1)
  const x = (i: number) => PAD.left + (slots ? step * (i + 0.5) : step * i)
  const lo = scale[0]
  const hi = scale[scale.length - 1]
  const y = (v: number) => PAD.top + innerH - ((v - lo) / (hi - lo || 1)) * innerH
  const shown = active !== null && active < n ? active : null

  const point = (e: PointerEvent) => {
    const box = ref.current!.getBoundingClientRect()
    const px = e.clientX - box.left - PAD.left
    setActive(Math.max(0, Math.min(n - 1, slots ? Math.floor(px / step) : Math.round(px / step))))
  }
  const key = (e: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }
    if (e.key === 'Escape') setActive(null)
    else if (e.key in moves) {
      e.preventDefault()
      setActive((a) => Math.max(0, Math.min(n - 1, (a ?? n - 1) + (a === null ? 0 : moves[e.key]))))
    }
  }

  const labelCount = Math.max(2, Math.min(n, Math.floor(innerW / 90)))
  const labelAt = Array.from({ length: labelCount }, (_, i) => Math.round((i * (n - 1)) / Math.max(1, labelCount - 1)))
  const row = shown === null ? null : rows[shown]
  const name = (at: number) => (unit === 'week' ? `Week of ${day(at)}` : day(at))

  return (
    <div
      ref={ref}
      className="chart"
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to read each ${unit}.`}
      onKeyDown={key}
      onBlur={() => setActive(null)}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={() => setActive(null)}
    >
      {width > 0 && n > 0 && (
        <svg height={height} aria-hidden="true">
          {scale.map((t) => (
            <g key={t}>
              <line className={t === lo ? 'base' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
              <text x={PAD.left - 10} y={y(t) + 4} textAnchor="end">
                {format(t)}
              </text>
            </g>
          ))}
          {[...new Set(labelAt)].map((i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 && !slots ? 'start' : i === n - 1 ? 'end' : 'middle'}>
              {day(rows[i].at)}
            </text>
          ))}
          {marks({ x, y, step, active: shown, base: y(lo) })}
        </svg>
      )}
      {row && shown !== null && (
        <div className="tip" style={x(shown) > width / 2 ? { right: width - x(shown) + 14 } : { left: x(shown) + 14 }}>
          <b>{name(row.at)}</b>
          {[...series].reverse().map((s) => (
            <div key={s.key}>
              <i className="swatch" style={{ background: s.color }} />
              <span>{s.label}</span>
              <strong className="num">{format(row.values[s.key] ?? 0)}</strong>
            </div>
          ))}
          {total && (
            <div>
              <i className="swatch" />
              <span>Total</span>
              <strong className="num">{format(series.reduce((a, s) => a + (row.values[s.key] ?? 0), 0))}</strong>
            </div>
          )}
        </div>
      )}
      <span className="sr" aria-live="polite">
        {row && `${name(row.at)}: ${series.map((s) => `${s.label} ${format(row.values[s.key] ?? 0)}`).join(', ')}`}
      </span>
    </div>
  )
}

/** Lines with a soft fill. The scale hugs the data, since a line shows change, not size. */
export function LineChart(props: Props) {
  const id = useId()
  const all = props.rows.flatMap((r) => props.series.map((s) => r.values[s.key] ?? 0))
  const hi = Math.max(1, ...all)
  const lo = Math.min(hi, ...all)
  const scale = ticks(lo > hi * 0.4 ? lo : 0, hi)
  return (
    <Frame
      {...props}
      scale={scale}
      slots={false}
      marks={({ x, y, active, base }) => (
        <>
          {active !== null && <line className="cross" x1={x(active)} x2={x(active)} y1={PAD.top} y2={base} />}
          {props.series.map((s) => {
            const line = props.rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r.values[s.key] ?? 0).toFixed(1)}`).join('')
            const dot = active ?? props.rows.length - 1
            return (
              <g key={id + s.key}>
                {props.series.length === 1 && (
                  <path d={`${line}L${x(props.rows.length - 1)} ${base}L${x(0)} ${base}Z`} fill={s.color} opacity=".1" />
                )}
                <path d={line} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                <circle cx={x(dot)} cy={y(props.rows[dot].values[s.key] ?? 0)} r="5" fill={s.color} stroke="var(--surface)" strokeWidth="2" />
              </g>
            )
          })}
        </>
      )}
    />
  )
}

/** Stacked bars. First series sits on the bottom. */
export function StackChart(props: Props) {
  const totals = props.rows.map((r) => props.series.reduce((a, s) => a + (r.values[s.key] ?? 0), 0))
  const scale = ticks(0, Math.max(1, ...totals))
  return (
    <Frame
      {...props}
      scale={scale}
      slots
      total={props.series.length > 1}
      marks={({ x, y, step, active, base }) => {
        const w = Math.max(1, Math.min(24, step - 2))
        return props.rows.map((r, i) => {
          let sum = 0
          const parts = props.series.filter((s) => (r.values[s.key] ?? 0) > 0)
          return (
            <g key={r.at} opacity={active === null || active === i ? 1 : 0.4}>
              {parts.map((s, k) => {
                const y0 = y(sum)
                sum += r.values[s.key]
                const y1 = y(sum)
                const top = k === parts.length - 1
                const bottom = k === 0 ? base : y0 - 2
                const h = Math.max(0, bottom - y1)
                const c = top ? Math.min(4, w / 2, h) : 0
                const left = x(i) - w / 2
                return (
                  <path
                    key={s.key}
                    fill={s.color}
                    d={`M${left} ${bottom}V${y1 + c}q0 ${-c} ${c} ${-c}h${w - 2 * c}q${c} 0 ${c} ${c}V${bottom}Z`}
                  />
                )
              })}
            </g>
          )
        })
      }}
    />
  )
}

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="legend">
      {series.map((s) => (
        <li key={s.key}>
          <i className="swatch" style={{ background: s.color }} />
          {s.label}
        </li>
      ))}
    </ul>
  )
}

/** The same numbers as a table, newest first. */
export function ChartTable({ rows, series, format, unit = 'day' }: Pick<Props, 'rows' | 'series' | 'format' | 'unit'>) {
  return (
    <div className="tablewrap" tabIndex={0} role="region" aria-label="Chart numbers as a table">
      <table className="table">
        <thead>
          <tr>
            <th>{unit === 'week' ? 'Week of' : 'Day'}</th>
            {series.map((s) => (
              <th key={s.key} className="r">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.at}>
              <td>{day(r.at)}</td>
              {series.map((s) => (
                <td key={s.key} className="r">
                  {format(r.values[s.key] ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
