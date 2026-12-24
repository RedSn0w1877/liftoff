import { useEffect, useState, type ComponentType } from 'react'
import {
  Buildings,
  ChatCircleDots,
  CurrencyDollar,
  DotsThree,
  GearSix,
  Kanban,
  Moon,
  Record as RecordIcon,
  ShieldCheck,
  Sun,
  UsersThree,
  type IconProps,
} from '@phosphor-icons/react'
import { Sheet } from './components/ui'
import { startHeartbeat, updateSettings, useStore } from './lib/store'
import { href, useRoute, type Page } from './lib/route'
import { Office } from './pages/Office'
import { Crew } from './pages/Crew'
import { Chat } from './pages/Chat'
import { Work } from './pages/Work'
import { Blackbox } from './pages/Blackbox'
import { Earnings } from './pages/Earnings'
import { Moderation } from './pages/Moderation'
import { Settings } from './pages/Settings'

interface NavItem {
  page: Page
  label: string
  icon: ComponentType<IconProps>
}

const GROUPS: NavItem[][] = [
  [
    { page: 'office', label: 'Office', icon: Buildings },
    { page: 'crew', label: 'Crew', icon: UsersThree },
    { page: 'chat', label: 'Chat', icon: ChatCircleDots },
    { page: 'work', label: 'Work', icon: Kanban },
  ],
  [
    { page: 'earnings', label: 'Earnings', icon: CurrencyDollar },
    { page: 'moderation', label: 'Moderation', icon: ShieldCheck },
    { page: 'blackbox', label: 'Blackbox', icon: RecordIcon },
  ],
  [{ page: 'settings', label: 'Settings', icon: GearSix }],
]
const TABS = GROUPS[0]
const MORE = [...GROUPS[1], ...GROUPS[2]]

const PAGES: Record<Page, ComponentType<{ arg: string | null }>> = {
  office: Office,
  crew: Crew,
  chat: Chat,
  work: Work,
  blackbox: Blackbox,
  earnings: Earnings,
  moderation: Moderation,
  settings: Settings,
}

function useTheme() {
  const theme = useStore((s) => s.settings.theme)
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSystemDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const shown = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
  useEffect(() => {
    document.documentElement.dataset.theme = shown
  }, [shown])
  return shown
}

function Mark() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--accent)" />
      <path d="M9 23V9h4v10h4v4zM19 9h4v14h-4z" fill="var(--on-accent)" />
    </svg>
  )
}

function NavLink({ item, active, count, onClick }: { item: NavItem; active: boolean; count?: number; onClick?: () => void }) {
  const Icon = item.icon
  return (
    <a className="navlink" href={href(item.page)} aria-current={active ? 'page' : undefined} onClick={onClick}>
      <Icon size={20} weight={active ? 'fill' : 'regular'} />
      {item.label}
      {!!count && (
        <span className="count">
          {count}
          <span className="sr"> waiting</span>
        </span>
      )}
    </a>
  )
}

export function App() {
  const { page, arg } = useRoute()
  const theme = useTheme()
  const openReports = useStore((s) => s.reports.filter((r) => r.status === 'open').length)
  const [more, setMore] = useState(false)
  const Current = PAGES[page]
  const label = [...TABS, ...MORE].find((i) => i.page === page)!.label

  useEffect(startHeartbeat, [])
  useEffect(() => {
    document.title = `${label} · Liftoff`
    window.scrollTo(0, 0)
  }, [label])

  const flip = () => updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })
  const ThemeIcon = theme === 'dark' ? Sun : Moon
  const flipText = theme === 'dark' ? 'Light mode' : 'Dark mode'
  const inMore = MORE.some((i) => i.page === page)

  return (
    <div className="app">
      <aside className="rail">
        <a className="brand" href={href('office')}>
          <Mark />
          Liftoff
        </a>
        <nav aria-label="Main">
          {GROUPS.map((group, i) => (
            <ul key={i} style={i === 2 ? { marginTop: 'auto' } : undefined}>
              {i === 2 && (
                <li>
                  <button type="button" className="navlink" style={{ width: '100%' }} onClick={flip}>
                    <ThemeIcon size={20} />
                    {flipText}
                  </button>
                </li>
              )}
              {group.map((item) => (
                <li key={item.page}>
                  <NavLink item={item} active={item.page === page} count={item.page === 'moderation' ? openReports : undefined} />
                </li>
              ))}
            </ul>
          ))}
        </nav>
      </aside>

      <main className="main">
        <div className="page" data-page={page}>
          <Current arg={arg} />
        </div>
      </main>

      <nav className="tabbar" aria-label="Main">
        {TABS.map(({ page: p, label: text, icon: Icon }) => (
          <a key={p} className="tab" href={href(p)} aria-current={p === page ? 'page' : undefined}>
            <span className="pip">
              <Icon size={22} weight={p === page ? 'fill' : 'regular'} />
            </span>
            {text}
          </a>
        ))}
        <button type="button" className="tab" aria-current={inMore ? 'page' : undefined} aria-expanded={more} onClick={() => setMore(true)}>
          <span className="pip">
            <DotsThree size={22} weight="bold" />
          </span>
          More
          {openReports > 0 && (
            <span className="dot">
              <span className="sr">, {openReports} reports waiting</span>
            </span>
          )}
        </button>
      </nav>

      {more && (
        <Sheet title="More" onClose={() => setMore(false)}>
          <ul style={{ display: 'grid', gap: 4 }}>
            {MORE.map((item) => (
              <li key={item.page}>
                <NavLink
                  item={item}
                  active={item.page === page}
                  count={item.page === 'moderation' ? openReports : undefined}
                  onClick={() => setMore(false)}
                />
              </li>
            ))}
            <li>
              <button type="button" className="navlink" style={{ width: '100%' }} onClick={flip}>
                <ThemeIcon size={20} />
                {flipText}
              </button>
            </li>
          </ul>
        </Sheet>
      )}
    </div>
  )
}
