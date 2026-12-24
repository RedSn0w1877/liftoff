export type ModelId = 'claude-opus-5-6' | 'claude-sonnet-5-6' | 'claude-haiku-5-5'
export type Effort = 'low' | 'medium' | 'high'
export type Team = 'Build' | 'Design' | 'Growth' | 'Support' | 'Safety'
export type Status = 'free' | 'busy' | 'away'

/** One AI coworker. `brief` + `traits` + `notes` are what make each brain its own. */
export interface Person {
  id: string
  name: string
  role: string
  team: Team
  brief: string
  traits: string[]
  /** Things this person should always remember. Sent with every message. */
  notes: string
  /** Seed for the drawn portrait. */
  face: number
  model: ModelId
  effort: Effort
  status: Status
  joinedAt: number
}

export interface Message {
  id: string
  threadId: string
  /** 'you' or a person id */
  from: string
  text: string
  at: number
  /** Set while the reply is still coming in. */
  streaming?: boolean
  /** Plain-words problem, shown with a retry button. */
  error?: string
  /** Dollars this reply cost. */
  cost?: number
}

export interface Thread {
  id: string
  title: string
  members: string[]
  kind: 'dm' | 'room'
}

export type EventKind = 'crew' | 'chat' | 'work' | 'money' | 'safety' | 'users' | 'system'

export interface LogEvent {
  id: string
  at: number
  /** 'you', 'system', a person id, or a made-up customer name for demo rows */
  actor: string
  kind: EventKind
  text: string
  detail?: string
  /** true = made-up demo activity, false = really happened in this app */
  demo: boolean
}

export type TaskStatus = 'todo' | 'doing' | 'done'

export interface Task {
  id: string
  title: string
  assignee: string | null
  status: TaskStatus
  createdBy: string
  at: number
}

export type ReportStatus = 'open' | 'kept' | 'removed' | 'warned'

export interface Report {
  id: string
  author: string
  text: string
  where: string
  reason: string
  at: number
  status: ReportStatus
  /** What an AI reviewer thought, if you asked one. */
  opinion?: { by: string; call: Exclude<ReportStatus, 'open'>; why: string }
  demo: boolean
}

export interface Settings {
  theme: 'light' | 'dark' | 'system'
  serverUrl: string
  passcode: string
  demoActivity: boolean
}

export interface Usage {
  at: number
  person: string
  model: ModelId
  input: number
  output: number
  cost: number
}

/** Moving demo numbers. Never saved. */
export interface Live {
  users: number
  online: number
  revenueToday: number
}

export interface State {
  people: Person[]
  threads: Thread[]
  messages: Message[]
  log: LogEvent[]
  tasks: Task[]
  reports: Report[]
  usage: Usage[]
  settings: Settings
  live: Live
}
