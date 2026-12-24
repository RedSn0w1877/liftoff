import { useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { ArrowSquareOut, Check, CheckCircle, CircleNotch, Eye, EyeSlash, WarningCircle } from '@phosphor-icons/react'
import { Face } from '../components/Face'
import { PageHead } from '../components/ui'
import { BrainError, brainReady, testBrain } from '../lib/brain'
import { cents, count, short } from '../lib/format'
import { resetEverything, updateSettings, useStore } from '../lib/store'
import type { Settings as Saved } from '../lib/types'
import './settings.css'

/* ---------- brains ---------- */

const LOCAL = /^(localhost|127\.0\.0\.1)(:|\/|$)/
const isLocal = LOCAL.test(window.location.host)

/** Adds the https:// people leave off, and drops trailing slashes. */
function tidyLink(raw: string) {
  const link = raw.trim().replace(/\/+$/, '')
  if (!link || /^[a-z]+:\/\//i.test(link)) return link
  return `${LOCAL.test(link) ? 'http' : 'https'}://${link}`
}

/** The passcode rides along with every call, so plain http is only ok on this machine. */
function linkProblem(link: string) {
  if (!URL.canParse(link)) return "That link doesn't look right. It should be like https://your-server.vercel.app"
  const { protocol, host } = new URL(link)
  if (protocol === 'https:' || (protocol === 'http:' && LOCAL.test(host))) return null
  return 'The link has to start with https://'
}

type Test = { step: 'idle' | 'checking' | 'works' } | { step: 'problem'; text: string }

function Brains() {
  const { serverUrl, passcode } = useStore((s) => s.settings)
  const [show, setShow] = useState(false)
  const [test, setTest] = useState<Test>({ step: 'idle' })
  const run = useRef(0)
  const ready = brainReady()
  const checking = test.step === 'checking'

  const edit = (patch: Partial<Saved>) => {
    run.current++ // An answer about the old values doesn't count anymore.
    setTest({ step: 'idle' })
    updateSettings(patch)
  }

  const check = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || checking) return
    const link = tidyLink(serverUrl)
    updateSettings({ serverUrl: link })
    const problem = linkProblem(link)
    if (problem) return setTest({ step: 'problem', text: problem })
    const mine = ++run.current
    setTest({ step: 'checking' })
    let result: Test = { step: 'works' }
    try {
      await testBrain()
    } catch (err) {
      result = { step: 'problem', text: err instanceof BrainError ? err.message : 'Something broke. Try again.' }
    }
    if (mine === run.current) setTest(result)
  }

  return (
    <section>
      <h2>Hook up the brains</h2>
      <p className="settings-lead">
        Your API key lives on your hidden server, never in this site.
        <br />
        The passcode is remembered in this browser.
      </p>
      <form className="settings-form" onSubmit={check} noValidate>
        <div className="field">
          <label htmlFor="settings-link">Server link</label>
          <input
            id="settings-link"
            className="input"
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://your-server.vercel.app"
            value={serverUrl}
            onChange={(e) => edit({ serverUrl: e.target.value })}
            onBlur={() => {
              const link = tidyLink(serverUrl)
              if (link !== serverUrl) updateSettings({ serverUrl: link })
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="settings-pass">Passcode</label>
          <div className="settings-pass">
            <input
              id="settings-pass"
              className="input"
              type={show ? 'text' : 'password'}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={passcode}
              onChange={(e) => edit({ passcode: e.target.value })}
            />
            <button type="button" className="iconbtn" aria-label={show ? 'Hide passcode' : 'Show passcode'} onClick={() => setShow(!show)}>
              {show ? <EyeSlash size={19} /> : <Eye size={19} />}
            </button>
          </div>
        </div>
        <div className="settings-test">
          <button type="submit" className="btn main-action" disabled={!ready} aria-disabled={checking}>
            Test it
          </button>
          <p role="status" data-step={test.step}>
            {test.step === 'idle' && (ready ? 'Saved as you type.' : 'Fill in both boxes first.')}
            {checking && (
              <>
                <CircleNotch className="settings-spin" size={18} weight="bold" /> Checking
              </>
            )}
            {test.step === 'works' && (
              <>
                <CheckCircle size={18} weight="fill" /> It works. Go talk to someone.
              </>
            )}
            {test.step === 'problem' && (
              <>
                <WarningCircle size={18} weight="fill" /> <span>{test.text}</span>
              </>
            )}
          </p>
        </div>
      </form>
      <details className="settings-steps">
        <summary>How to set up the server</summary>
        <ol>
          <li>
            On Vercel, make a new project from this site's GitHub repo. Set the root directory to <code className="mono">server</code>.
          </li>
          <li>
            Add these three environment variables there:
            <dl>
              <div>
                <dt className="mono">ANTHROPIC_API_KEY</dt>
                <dd>Your key from the Claude Console.</dd>
              </div>
              <div>
                <dt className="mono">PASSCODE</dt>
                <dd>Make up a long one. It keeps strangers from spending your money.</dd>
              </div>
              <div>
                <dt className="mono">ALLOWED_ORIGIN</dt>
                <dd>
                  {isLocal ? 'Your live site, like ' : 'This site: '}
                  <code className="mono">{isLocal ? 'https://yourname.github.io' : window.location.origin}</code>. Leave off anything after that.
                </dd>
              </div>
            </dl>
          </li>
          <li>Deploy it. If you change a variable later, deploy again so it kicks in.</li>
          <li>Paste the server link and the same passcode in the boxes above.</li>
          <li>Press Test it.</li>
        </ol>
      </details>
    </section>
  )
}

/* ---------- look ---------- */

type Tokens = Record<string, string>

/** Reads both themes out of tokens.css, so the previews always match the real thing. */
function readThemes() {
  const light: Tokens = {}
  const dark: Tokens = {}
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue // Sheets from other sites (like browser extensions) can't be read.
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSStyleRule)) continue
      const into = rule.selectorText === ':root' ? light : /^:root\[data-theme=["']?dark["']?\]$/.test(rule.selectorText) ? dark : null
      if (!into) continue
      for (const name of rule.style) if (name.startsWith('--')) into[name] = rule.style.getPropertyValue(name)
    }
  }
  return { light, dark: { ...light, ...dark } }
}

function Mini({ tokens }: { tokens: Tokens }) {
  return (
    <span className="settings-mini" style={tokens as CSSProperties}>
      <span className="settings-mini-rail">
        <i />
        <i />
        <i />
      </span>
      <span className="settings-mini-page">
        <i />
        <span>
          <i />
          <i />
          <b />
        </span>
      </span>
    </span>
  )
}

const LOOKS: { value: Saved['theme']; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Match my device' },
]

function Look() {
  const theme = useStore((s) => s.settings.theme)
  const { light, dark } = useMemo(readThemes, [])
  return (
    <section>
      <fieldset className="settings-looks">
        <legend>
          <h2>Look</h2>
        </legend>
        {LOOKS.map((l) => (
          <label key={l.value}>
            <input className="sr" type="radio" name="theme" value={l.value} checked={theme === l.value} onChange={() => updateSettings({ theme: l.value })} />
            <span className="settings-shot" aria-hidden="true">
              <Mini tokens={l.value === 'dark' ? dark : light} />
              {l.value === 'system' && <Mini tokens={dark} />}
            </span>
            <span className="settings-lookname">
              <span className="settings-tick">{theme === l.value && <Check size={12} weight="bold" />}</span>
              {l.label}
            </span>
          </label>
        ))}
      </fieldset>
    </section>
  )
}

/* ---------- demo activity ---------- */

function Demo() {
  const on = useStore((s) => s.settings.demoActivity)
  return (
    <section className="settings-demo">
      <div>
        <h2 id="settings-demo">Demo activity</h2>
        <p id="settings-demo-hint" className="settings-lead">
          Keeps the made-up users, money, and log rows moving. Turn it off and they sit still.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        className="settings-switch"
        aria-checked={on}
        aria-labelledby="settings-demo"
        aria-describedby="settings-demo-hint"
        onClick={() => updateSettings({ demoActivity: !on })}
      >
        <span aria-hidden="true">{on ? 'On' : 'Off'}</span>
        <i />
      </button>
    </section>
  )
}

/* ---------- spending ---------- */

const GONE = 'gone'
const calls = (n: number) => `${count(n)} ${n === 1 ? 'call' : 'calls'}`

function Spending() {
  const usage = useStore((s) => s.usage)
  const people = useStore((s) => s.people)
  const rows = useMemo(() => {
    const byWho = new Map<string, { id: string; calls: number; input: number; output: number; cost: number }>()
    for (const u of usage) {
      // People who were let go only leave an id behind, so they share one row.
      const id = u.person === 'system' || people.some((p) => p.id === u.person) ? u.person : GONE
      const row = byWho.get(id) ?? { id, calls: 0, input: 0, output: 0, cost: 0 }
      row.calls++
      row.input += u.input
      row.output += u.output
      row.cost += u.cost
      byWho.set(id, row)
    }
    return [...byWho.values()].sort((a, b) => b.cost - a.cost)
  }, [usage, people])
  const sum = (key: 'input' | 'output' | 'cost') => rows.reduce((a, r) => a + r[key], 0)

  return (
    <section>
      <h2>AI spending</h2>
      <p className="settings-lead">
        {usage.length ? "This is an estimate from Claude's list prices. " : 'Nothing spent yet. Each AI reply adds to an estimate here. '}
        The{' '}
        <a href="https://platform.claude.com" target="_blank" rel="noreferrer">
          Claude Console
          <ArrowSquareOut size={14} aria-hidden="true" />
          <span className="sr"> (opens a new tab)</span>
        </a>{' '}
        has the real bill.
      </p>
      {usage.length > 0 && (
        <>
          <dl className="settings-totals">
            <div>
              <dt>Cost</dt>
              <dd>{cents(sum('cost'))}</dd>
            </div>
            <div>
              <dt>Calls</dt>
              <dd>{count(usage.length)}</dd>
            </div>
            <div>
              <dt>Tokens in</dt>
              <dd>{short(sum('input'))}</dd>
            </div>
            <div>
              <dt>Tokens out</dt>
              <dd>{short(sum('output'))}</dd>
            </div>
          </dl>
          <table className="table settings-table">
            <caption className="sr">AI spending per person</caption>
            <thead>
              <tr>
                <th scope="col">Who</th>
                <th scope="col" className="r settings-wide">
                  Calls
                </th>
                <th scope="col" className="r settings-wide">
                  Tokens in
                </th>
                <th scope="col" className="r settings-wide">
                  Tokens out
                </th>
                <th scope="col" className="r">
                  Cost
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const person = people.find((p) => p.id === r.id)
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="settings-who">
                        {person && <Face seed={person.face} size={28} />}
                        <span>
                          {person?.name ?? (r.id === GONE ? 'People who left' : 'Summoning new people')}
                          <small className="num">
                            {calls(r.calls)}, {short(r.input)} in, {short(r.output)} out
                          </small>
                        </span>
                      </div>
                    </td>
                    <td className="r settings-wide">{count(r.calls)}</td>
                    <td className="r settings-wide">{short(r.input)}</td>
                    <td className="r settings-wide">{short(r.output)}</td>
                    <td className="r settings-cost">{cents(r.cost)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}

/* ---------- start over ---------- */

function StartOver() {
  const [step, setStep] = useState<'start' | 'ask' | 'back' | 'done'>('start')
  return (
    <section>
      <h2>Start over</h2>
      {step === 'ask' ? (
        <div className="settings-confirm" role="group" aria-label="Confirm starting over">
          <p>
            <strong>This wipes everything but your settings.</strong> The people you made, all chats, tasks, mod calls, the real log, and your spending history go
            away for good. The starter crew comes back like new. Your server link, passcode, and look stay.
          </p>
          <div>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                resetEverything()
                setStep('done')
              }}
            >
              Yes, wipe it all
            </button>
            {/* The safe choice gets the focus. */}
            <button type="button" className="btn" autoFocus onClick={() => setStep('back')}>
              Never mind
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="settings-lead">Go back to day one with the starter crew. Your settings stay.</p>
          <div className="settings-reset">
            <button type="button" className="btn danger" autoFocus={step !== 'start'} onClick={() => setStep('ask')}>
              Start over
            </button>
            <p role="status">
              {step === 'done' && (
                <>
                  <CheckCircle size={18} weight="fill" /> All wiped. Fresh start.
                </>
              )}
            </p>
          </div>
        </>
      )}
    </section>
  )
}

export function Settings() {
  return (
    <div className="settings">
      <PageHead title="Settings">Everything here saves in this browser.</PageHead>
      <div className="card settings-panel">
        <Brains />
        <Look />
        <Demo />
        <Spending />
        <StartOver />
      </div>
    </div>
  )
}
