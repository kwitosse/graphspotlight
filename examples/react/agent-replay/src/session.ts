// Reads the session files that Claude Code writes to ~/.claude/projects.
// The format is not documented and changes, so nothing here is taken for
// granted: unknown lines are skipped and missing fields stay empty.
import type { Agent, ChangeLine, Kind, Run, Step } from './run'

type Data = Record<string, unknown>

const MAX_TEXT = 4000
const MAX_CHANGE = 80

interface Entry {
  type: 'user' | 'assistant'
  /** Empty for the main agent. */
  agentId: string
  /** The call that started the agent, if the line says so. */
  startedBy: string
  uuid: string
  parent: string
  time: number
  messageId: string
  content: unknown
  extra: Data
  hidden: boolean
  outputTokens: number
}

export class SessionError extends Error {}

/** Reads one session, with the files of its subagents if there are any. */
export function readSession(texts: readonly string[]): Run {
  const entries: Entry[] = []
  const seen = new Set<string>()
  const titles = { custom: '', summary: '' }
  let folder = ''
  for (const text of texts)
    for (const line of lines(text)) {
      const data = parse(line)
      if (!data) continue
      folder ||= string(data.cwd)
      titles.custom = string(data.customTitle) || titles.custom
      if (data.type === 'summary')
        titles.summary = string(data.summary) || titles.summary
      const entry = readEntry(data)
      if (!entry) continue
      // A resumed session repeats lines.
      if (entry.uuid) {
        if (seen.has(entry.uuid)) continue
        seen.add(entry.uuid)
      }
      entries.push(entry)
    }
  if (entries.length === 0)
    throw new SessionError('No steps of a Claude Code session in this file.')
  nameOldSubagents(entries)
  // A subagent file on its own is a run too.
  if (entries.every(({ agentId }) => agentId !== ''))
    for (const entry of entries) entry.agentId = ''
  // Lines without a usable time happened right after the line before them.
  let last = entries.find(({ time }) => time > 0)?.time ?? 0
  for (const entry of entries) last = entry.time = entry.time || last
  entries.sort((a, b) => a.time - b.time)
  return build(entries, folder, titles.custom || titles.summary)
}

function build(entries: readonly Entry[], folder: string, title: string): Run {
  const zero = entries[0]!.time
  const end = entries.at(-1)!.time - zero
  const steps: Step[] = []
  const calls = new Map<string, Step>()
  const open = new Set<Step>()
  const agentIndex = new Map([['', 0]])
  const agents: Agent[] = [{ name: 'Main agent', startedBy: null }]
  const startedBy = new Map<string, string>()
  const tokens = new Map<string, number>()
  // Text waits here until its message turns out to have a call or not.
  const pending = new Map<number, { batch: string; text: string; at: number }>()

  for (const { agentId, startedBy: call, extra, content } of entries) {
    if (agentId && call) startedBy.set(agentId, call)
    const started = string(extra.agentId)
    for (const block of blocks(content))
      if (block.type === 'tool_result' && started)
        startedBy.set(started, string(block.tool_use_id))
  }

  function agentOf(id: string): number {
    const known = agentIndex.get(id)
    if (known !== undefined) return known
    const by = startedBy.get(id) ?? ''
    agentIndex.set(id, agents.length)
    agents.push({ name: '', startedBy: by || null })
    return agents.length - 1
  }
  function add(step: Partial<Step> & Pick<Step, 'kind' | 'agent' | 'start'>) {
    const full: Step = {
      id: `s${steps.length + 1}`,
      batch: `b${steps.length + 1}`,
      end: step.start,
      tool: '',
      label: '',
      note: '',
      input: '',
      result: '',
      failed: false,
      files: [],
      change: [],
      ...step
    }
    steps.push(full)
    return full
  }
  function flush(agent: number) {
    const text = pending.get(agent)
    pending.delete(agent)
    if (text?.text)
      add({
        kind: 'message',
        agent,
        start: text.at,
        label: firstLine(text.text),
        result: clip(text.text)
      })
  }

  for (const entry of entries) {
    const start = entry.time - zero
    const agent = agentOf(entry.agentId)
    if (entry.type === 'assistant') {
      const batch = entry.messageId || entry.uuid
      if (batch)
        tokens.set(batch, Math.max(tokens.get(batch) ?? 0, entry.outputTokens))
      if (pending.get(agent)?.batch !== batch) flush(agent)
      for (const block of blocks(entry.content)) {
        if (block.type === 'text' && string(block.text).trim()) {
          const before = pending.get(agent)?.text
          const text = string(block.text).trim()
          pending.set(agent, {
            batch,
            text: before ? `${before}\n\n${text}` : text,
            at: start
          })
        }
        if (block.type !== 'tool_use') continue
        const id = string(block.id)
        if (calls.has(id)) continue
        const note = pending.get(agent)?.text ?? ''
        pending.delete(agent)
        const step = add({
          ...describe(string(block.name), object(block.input), folder),
          agent,
          start,
          end,
          note: clip(note),
          batch: `${agent}:${batch}`
        })
        if (id) calls.set(id, step)
        open.add(step)
      }
      continue
    }
    flush(agent)
    let isResult = false
    for (const block of blocks(entry.content)) {
      if (block.type !== 'tool_result') continue
      isResult = true
      const step = calls.get(string(block.tool_use_id))
      if (!step || !open.delete(step)) continue
      step.end = Math.max(step.start, start)
      step.failed = block.is_error === true
      step.result = clip(withoutTags(textOf(block.content)))
      if (step.failed && step.kind === 'edit') step.change = []
      else step.change = patchOf(entry.extra) ?? step.change
    }
    if (isResult || entry.hidden || agent !== 0) continue
    const text = promptOf(textOf(entry.content))
    if (text)
      add({
        kind: 'prompt',
        agent,
        start,
        label: firstLine(text),
        input: clip(text)
      })
  }
  for (const agent of agentIndex.values()) flush(agent)
  if (steps.length === 0)
    throw new SessionError('No steps of a Claude Code session in this file.')

  agents.forEach((agent, index) => {
    if (index === 0) return
    const step = calls.get(agent.startedBy ?? '')
    // Without a match, the agent branches off where it began.
    const first = steps.find((item) => item.agent === index)
    agent.startedBy =
      step?.id ??
      steps.findLast(
        (item) => item.agent === 0 && item.start <= (first?.start ?? 0)
      )?.id ??
      null
    agent.name = step?.label || `Subagent ${index}`
  })
  steps.sort((a, b) => a.start - b.start)
  return {
    title:
      title ||
      steps.find(({ kind }) => kind === 'prompt')?.label ||
      'Your session',
    agents,
    steps,
    outputTokens: [...tokens.values()].reduce((sum, value) => sum + value, 0)
  }
}

function readEntry(line: Data): Entry | null {
  let data = line
  let startedBy = ''
  let agentId = string(line.agentId)
  // While a subagent works, its lines can arrive wrapped in progress lines.
  if (line.type === 'progress') {
    const progress = object(line.data)
    if (progress.type !== 'agent_progress') return null
    startedBy = string(line.parentToolUseID)
    agentId = string(progress.agentId) || startedBy
    data = object(progress.message)
  }
  const { type } = data
  if (type !== 'user' && type !== 'assistant') return null
  const message = object(data.message)
  return {
    type,
    agentId:
      agentId || (data.isSidechain === true ? `side:${string(data.uuid)}` : ''),
    startedBy,
    uuid: string(data.uuid),
    parent: string(data.parentUuid),
    time: Date.parse(string(data.timestamp) || string(line.timestamp)) || 0,
    messageId: string(message.id),
    content: message.content,
    extra: object(data.toolUseResult),
    hidden: data.isMeta === true || data.isCompactSummary === true,
    outputTokens: number(object(message.usage).output_tokens)
  }
}

/** Older versions keep subagents in the main file, linked only by parents. */
function nameOldSubagents(entries: readonly Entry[]) {
  const byId = new Map(entries.map((entry) => [entry.uuid, entry]))
  const prompts = new Map<string, string[]>()
  for (const { content } of entries)
    for (const block of blocks(content)) {
      const prompt = string(object(block.input).prompt)
      if (block.type !== 'tool_use' || !prompt) continue
      prompts.set(prompt, [...(prompts.get(prompt) ?? []), string(block.id)])
    }
  for (const entry of entries) {
    if (!entry.agentId.startsWith('side:')) continue
    const parent = byId.get(entry.parent)
    if (parent?.agentId.startsWith('side:')) entry.agentId = parent.agentId
    else entry.startedBy = prompts.get(textOf(entry.content))?.shift() ?? ''
  }
}

const kinds: Record<string, Kind> = {
  Read: 'read',
  NotebookRead: 'read',
  Edit: 'edit',
  MultiEdit: 'edit',
  Write: 'edit',
  NotebookEdit: 'edit',
  Grep: 'search',
  Glob: 'search',
  LS: 'search',
  WebSearch: 'search',
  WebFetch: 'search',
  ToolSearch: 'search',
  Bash: 'run',
  PowerShell: 'run',
  Agent: 'agent',
  Task: 'agent'
}

function describe(
  tool: string,
  input: Data,
  folder: string
): Pick<Step, 'kind' | 'tool' | 'label' | 'input' | 'files' | 'change'> {
  const kind = kinds[tool] ?? 'other'
  const path = string(input.file_path) || string(input.notebook_path)
  const command = string(input.command)
  const files = (path ? [path] : []).map((file) => relative(file, folder))
  const shown = files[0] ?? ''
  const base = { kind, tool, files, change: [] as ChangeLine[] }
  if (kind === 'read' || kind === 'edit')
    return {
      ...base,
      label: shown.split(/[\\/]/).at(-1) || tool,
      input: shown,
      change: kind === 'edit' ? changeOf(input) : []
    }
  if (kind === 'run' && command) {
    const touched = filesInCommand(command)
    return {
      ...base,
      kind: touched.changes ? 'edit' : 'run',
      label: firstLine(command.replace(/^cd\s+\S+\s*(?:&&|;)\s*/, '')),
      input: clip(command),
      files: touched.files.map((file) => relative(file, folder))
    }
  }
  if (kind === 'agent')
    return {
      ...base,
      label: string(input.description) || 'Subagent',
      input: clip(string(input.prompt))
    }
  const main =
    string(input.pattern) ||
    string(input.query) ||
    string(input.url) ||
    string(input.path) ||
    string(input.description)
  const name = tool.startsWith('mcp__')
    ? (tool.split('__').at(-1) ?? tool)
    : tool
  return {
    ...base,
    tool: name,
    label: firstLine(kind === 'search' && main ? main : name || 'Tool'),
    input: clip(
      kind === 'search' && main ? main : JSON.stringify(input, null, 2)
    )
  }
}

/** Agents often read and write files with plain shell commands. */
function filesInCommand(command: string): {
  files: string[]
  changes: boolean
} {
  // The text of a here document is content, not a command.
  const head = command.replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*/, '')
  const written = [...head.matchAll(/(?:^|[^>&\d])>{1,2}\s*([^\s;&|<>]+)/g)]
    .map((match) => unquote(match[1]!))
    .filter(isFile)
  const inPlace: string[] = []
  const read: string[] = []
  for (const part of head.split(/&&|\|\||[;|\n]/)) {
    const words = part.trim().split(/\s+/)
    const program = words[0] ?? ''
    if (!/^(?:cat|head|tail|sed|nl|bat|less)$/.test(program)) continue
    const target = words.slice(1).map(unquote).filter(isFile)
    const into = program === 'sed' && words.some((word) => /^-i/.test(word))
    ;(into ? inPlace : read).push(...target)
  }
  const changed = [...written, ...inPlace]
  const files = changed.length > 0 ? changed : read
  return { files: [...new Set(files)], changes: changed.length > 0 }
}
const unquote = (word: string) => word.replace(/^['"]|['"]$/g, '')
const isFile = (word: string) =>
  /^[\w./~@+-]*[\w-]\.[A-Za-z]\w{0,9}$/.test(word) &&
  !word.startsWith('-') &&
  !word.startsWith('/dev/')

function changeOf(input: Data): ChangeLine[] {
  const edits = Array.isArray(input.edits) ? input.edits.map(object) : [input]
  const lines = edits.flatMap((edit) => [
    ...split(string(edit.old_string)).map((text) => ['-', text] as const),
    ...split(
      string(edit.new_string) || string(edit.content) || string(edit.new_source)
    ).map((text) => ['+', text] as const)
  ])
  return cut(lines)
}
/** The result holds the exact change with the lines around it. */
function patchOf(extra: Data): ChangeLine[] | null {
  if (!Array.isArray(extra.structuredPatch)) return null
  const lines = extra.structuredPatch
    .flatMap((hunk) => {
      const { lines } = object(hunk)
      return Array.isArray(lines) ? lines : []
    })
    .map(string)
    .filter((line) => /^[-+ ]/.test(line))
    .map((line) => [line[0], line.slice(1, 500)] as unknown as ChangeLine)
  return lines.length > 0 ? cut(lines) : null
}
const cut = (lines: readonly ChangeLine[]): ChangeLine[] =>
  lines.length > MAX_CHANGE
    ? [
        ...lines.slice(0, MAX_CHANGE),
        [' ', `${lines.length - MAX_CHANGE} more lines`]
      ]
    : [...lines]
const split = (text: string) =>
  text
    ? text
        .replace(/\n$/, '')
        .split('\n')
        .map((line) => line.slice(0, 500))
    : []

/** What the person typed, without the parts the app adds around it. */
function promptOf(text: string): string {
  const command = /<command-name>([^<]*)<\/command-name>/.exec(text)?.[1]
  if (command) {
    const args = /<command-args>([^<]*)<\/command-args>/.exec(text)?.[1]
    return `${command} ${args ?? ''}`.trim()
  }
  const shell = /<bash-input>([\s\S]*?)<\/bash-input>/.exec(text)?.[1]
  if (shell) return `! ${shell.trim()}`
  if (
    /^\s*<(?:local-command|bash-stdout|bash-stderr|task-notification)/.test(
      text
    )
  )
    return ''
  if (text.startsWith('[Request interrupted')) return ''
  return withoutTags(text)
}
const withoutTags = (text: string) =>
  text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  return blocks(content)
    .map((block) =>
      block.type === 'text'
        ? string(block.text)
        : block.type === 'image'
          ? '[Image]'
          : ''
    )
    .filter(Boolean)
    .join('\n')
}

function relative(path: string, folder: string): string {
  const base = folder.replace(/[\\/]$/, '')
  return base && (path.startsWith(`${base}/`) || path.startsWith(`${base}\\`))
    ? path.slice(base.length + 1)
    : path.replace(/^\.\//, '')
}
const firstLine = (text: string) => {
  const line = text.trim().split('\n')[0]!.trim()
  return line.length > 120 ? `${line.slice(0, 119)}…` : line
}
const clip = (text: string) =>
  text.length > MAX_TEXT
    ? `${text.slice(0, MAX_TEXT)}\n${(text.length - MAX_TEXT).toLocaleString('en')} more characters`
    : text

function* lines(text: string) {
  for (let at = 0; at < text.length;) {
    const next = text.indexOf('\n', at)
    const end = next < 0 ? text.length : next
    if (end > at) yield text.slice(at, end)
    at = end + 1
  }
}
function parse(line: string): Data | null {
  try {
    const value: unknown = JSON.parse(line)
    return isObject(value) ? value : null
  } catch {
    // The last line can be cut off while the agent is still writing.
    return null
  }
}
const isObject = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const object = (value: unknown): Data => (isObject(value) ? value : {})
const string = (value: unknown) => (typeof value === 'string' ? value : '')
const number = (value: unknown) =>
  typeof value === 'number' && value >= 0 ? value : 0
const blocks = (content: unknown): Data[] =>
  typeof content === 'string'
    ? [{ type: 'text', text: content }]
    : Array.isArray(content)
      ? content.filter(isObject)
      : []
