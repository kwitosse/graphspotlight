import { describe, expect, it } from 'vitest'
import { planRun } from '../examples/react/agent-replay/src/layout'
import { readPlace, writePlace } from '../examples/react/agent-replay/src/link'
import {
  clock,
  duration,
  filesOf,
  type Run
} from '../examples/react/agent-replay/src/run'
import { sampleRun } from '../examples/react/agent-replay/src/sample'
import {
  readSession,
  SessionError
} from '../examples/react/agent-replay/src/session'
import { createTimeline } from '../examples/react/agent-replay/src/timeline'

type Data = Record<string, unknown>
let count = 0
/** One line of a session file. Seconds count from the start of the run. */
function line(
  type: string,
  seconds: number,
  content: unknown,
  more: Data = {}
) {
  const { id, usage, ...rest } = more
  return {
    type,
    uuid: `u${++count}`,
    cwd: '/work/app',
    timestamp: new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString(),
    message: { id, usage, role: type, content },
    ...rest
  }
}
const call = (id: string, name: string, input: Data) => ({
  type: 'tool_use',
  id,
  name,
  input
})
const result = (id: string, content: unknown, failed = false) => ({
  type: 'tool_result',
  tool_use_id: id,
  content,
  is_error: failed
})
const file = (...lines: unknown[]) =>
  lines.map((item) => JSON.stringify(item)).join('\n')
const labels = (run: Run) => run.steps.map(({ kind, label }) => [kind, label])

describe('agent replay: session files', () => {
  it('reads prompts, notes, calls, results and changes', () => {
    const run = readSession([
      file(
        line('user', 0, 'Fix the total\n<system-reminder>x</system-reminder>'),
        // Each block of a message has its own line.
        line('assistant', 2, [{ type: 'thinking', thinking: 'hm' }], {
          id: 'm1'
        }),
        line('assistant', 2, [{ type: 'text', text: 'I run the tests.' }], {
          id: 'm1',
          usage: { output_tokens: 5 }
        }),
        line(
          'assistant',
          3,
          [call('t1', 'Bash', { command: 'cd /work/app && npm test' })],
          { id: 'm1', usage: { output_tokens: 9 } }
        ),
        line('user', 5, [result('t1', 'Exit code 1', true)]),
        line(
          'assistant',
          6,
          [
            call('t2', 'Edit', {
              file_path: '/work/app/src/a.ts',
              old_string: 'a',
              new_string: 'b'
            }),
            call('t3', 'Read', { file_path: '/work/app/src/b.ts' })
          ],
          { id: 'm2', usage: { output_tokens: 4 } }
        ),
        line('user', 7, [result('t2', [{ type: 'text', text: 'ok' }])], {
          toolUseResult: { structuredPatch: [{ lines: [' x', '-a', '+b'] }] }
        }),
        line('user', 8, [result('t3', 'text')]),
        line('assistant', 9, [{ type: 'text', text: 'Done.' }], { id: 'm3' })
      )
    ])
    expect(labels(run)).toEqual([
      ['prompt', 'Fix the total'],
      ['run', 'npm test'],
      ['edit', 'a.ts'],
      ['read', 'b.ts'],
      ['message', 'Done.']
    ])
    const [, test, edit, read] = run.steps
    expect(test).toMatchObject({
      note: 'I run the tests.',
      failed: true,
      start: 3000,
      end: 5000,
      result: 'Exit code 1'
    })
    expect(edit).toMatchObject({
      files: ['src/a.ts'],
      change: [
        [' ', 'x'],
        ['-', 'a'],
        ['+', 'b']
      ]
    })
    expect(edit!.batch).toBe(read!.batch)
    expect(run).toMatchObject({ title: 'Fix the total', outputTokens: 13 })
    expect(filesOf(run).map(({ path }) => path)).toEqual([
      'src/a.ts',
      'src/b.ts'
    ])
  })

  it('skips what it does not know, repeats and broken lines', () => {
    const prompt = line('user', 0, 'Go')
    const run = readSession([
      [
        JSON.stringify(prompt),
        JSON.stringify(prompt),
        'null',
        '[1]',
        '{"type":"file-history-snapshot","snapshot":{}}',
        '{"type":"assistant"}',
        '{"type":"user","message":{"content":[null,7,{"type":"new"}]}}',
        JSON.stringify(line('user', 1, 'hidden', { isMeta: true })),
        JSON.stringify(
          line('user', 1, '<local-command-stdout>x</local-command-stdout>')
        ),
        JSON.stringify(
          line('user', 2, '<command-name>/compact</command-name>')
        ),
        JSON.stringify(line('assistant', 3, [call('t', 'mcp__a__b', {})])),
        '{"type":"assistant","message":{"con'
      ].join('\n')
    ])
    expect(labels(run)).toEqual([
      ['prompt', 'Go'],
      ['prompt', '/compact'],
      ['other', 'b']
    ])
    for (const text of ['', 'hello', '{"a":1}'])
      expect(() => readSession([text])).toThrow(SessionError)
  })

  it('finds files in plain shell commands', () => {
    const commands = {
      'cat src/a.ts | head -5': ['run', 'src/a.ts'],
      "sed -i 's/a/b/' src/a.ts": ['edit', 'src/a.ts'],
      "cat > notes.md <<'E'\ncat other.ts\nE": ['edit', 'notes.md'],
      'npm test 2>/dev/null': ['run']
    }
    const run = readSession([
      file(
        ...Object.keys(commands).map((command, at) =>
          line('assistant', at, [call(`c${at}`, 'Bash', { command })])
        )
      )
    ])
    expect(run.steps.map(({ kind, files }) => [kind, ...files])).toEqual(
      Object.values(commands)
    )
  })

  const starts = line('assistant', 1, [
    call('a1', 'Agent', { description: 'Look around', prompt: 'Look' })
  ])
  const own = (more: Data) => [
    line('user', 2, 'Look', more),
    line('assistant', 3, [call('r1', 'Read', { file_path: 'x.ts' })], more),
    line('user', 4, [result('r1', 'x')], more)
  ]
  const ends = (more: Data) => line('user', 5, [result('a1', 'Found')], more)
  const side = { isSidechain: true, agentId: 'z9' }
  const old = own({ isSidechain: true })
  old[1]!.parentUuid = old[0]!.uuid
  old[2]!.parentUuid = old[1]!.uuid
  it.each([
    [
      'a file of their own',
      [
        file(
          line('user', 0, 'Go'),
          starts,
          ends({ toolUseResult: { agentId: 'z9' } })
        ),
        file(...own(side))
      ]
    ],
    [
      'progress lines',
      [
        file(
          line('user', 0, 'Go'),
          starts,
          ...own({}).map((message) => ({
            type: 'progress',
            parentToolUseID: 'a1',
            data: { type: 'agent_progress', agentId: 'z9', message }
          })),
          ends({})
        )
      ]
    ],
    [
      'side lines of older versions',
      [file(line('user', 0, 'Go'), starts, ...old, ends({}))]
    ]
  ])('finds subagents in %s', (_, texts) => {
    const run = readSession(texts)
    expect(labels(run)).toEqual([
      ['prompt', 'Go'],
      ['agent', 'Look around'],
      ['read', 'x.ts']
    ])
    expect(run.agents).toEqual([
      { name: 'Main agent', startedBy: null },
      { name: 'Look around', startedBy: run.steps[1]!.id }
    ])
    expect(run.steps[2]!.agent).toBe(1)
  })

  it('shows a subagent file on its own', () => {
    const run = readSession([file(...own(side))])
    expect(run.agents).toHaveLength(1)
    expect(labels(run)[0]).toEqual(['prompt', 'Look'])
  })
})

describe('agent replay: sample', () => {
  it('is complete and holds no private paths', () => {
    expect(sampleRun.agents).toHaveLength(3)
    expect(sampleRun.steps.filter(({ failed }) => failed)).toHaveLength(2)
    expect(sampleRun.steps.at(-1)!.kind).toBe('message')
    expect(JSON.stringify(sampleRun)).not.toMatch(
      /\/(?:home|Users|root|tmp)\/|sessionId/
    )
  })
})

describe('agent replay: timeline', () => {
  it('keeps the order, shortens waiting and maps back to real time', () => {
    const timeline = createTimeline(sampleRun)
    expect(timeline.start[0]).toBe(0)
    expect(timeline.start).toEqual(timeline.start.toSorted((a, b) => a - b))
    timeline.end.forEach((end, index) =>
      expect(end).toBeGreaterThanOrEqual(timeline.start[index]!)
    )
    const last = Math.max(...sampleRun.steps.map(({ end }) => end))
    expect(timeline.length).toBeLessThan(last)
    expect(timeline.realTime(0)).toBe(0)
    expect(timeline.realTime(timeline.length)).toBe(last)
    expect(timeline.started(0)).toBe(1)
    expect(timeline.started(timeline.length)).toBe(sampleRun.steps.length)
    expect(timeline.ended(timeline.length)).toBe(sampleRun.steps.length)
  })

  it('writes times', () => {
    expect([clock(187_000), clock(3_723_000)]).toEqual(['3:07', '1:02:03'])
    expect([duration(300), duration(4200), duration(5.4e6)]).toEqual([
      '300 ms',
      '4.2 s',
      '1 h 30 min'
    ])
  })
})

describe('agent replay: layout', () => {
  const plan = planRun(sampleRun)
  const at = (label: string) =>
    plan.steps[sampleRun.steps.findIndex((step) => step.label === label)]!

  it('gives subagents their own rows and everything its own place', () => {
    const [main, coupon, shipping] = [0, 1, 2].map(
      (agent) =>
        plan.steps[sampleRun.steps.findIndex((step) => step.agent === agent)]!
    )
    expect(coupon!.y).toBeLessThan(main!.y)
    expect(shipping!.y).toBeGreaterThan(main!.y)
    expect(at('Trace the coupon').y).toBe(coupon!.y)
    const places = [...plan.steps, ...plan.files].map(({ x, y }) => `${x} ${y}`)
    expect(new Set(places).size).toBe(places.length)
  })

  it('links only what exists, and every step but the first is reached', () => {
    const ids = new Set([
      ...sampleRun.steps.map(({ id }) => id),
      ...plan.files.map(({ id }) => id)
    ])
    for (const { source, target } of plan.links)
      expect([ids.has(source), ids.has(target)]).toEqual([true, true])
    const reached = new Set(plan.links.map(({ target }) => target))
    expect(
      sampleRun.steps.filter(({ id }) => !reached.has(id)).map(({ id }) => id)
    ).toEqual([sampleRun.steps[0]!.id])
    expect(new Set(plan.links.map(({ id }) => id)).size).toBe(plan.links.length)
  })

  it('breaks a long run into lines', () => {
    const steps = Array.from({ length: 300 }, (_, index) => ({
      ...sampleRun.steps[1]!,
      id: `x${index}`,
      batch: `y${index}`,
      start: index,
      end: index
    }))
    const long = planRun({
      ...sampleRun,
      agents: [sampleRun.agents[0]!],
      steps
    })
    expect(new Set(long.steps.map(({ y }) => y)).size).toBeGreaterThan(2)
  })
})

describe('agent replay: links', () => {
  it('reads what it writes and ignores the rest', () => {
    expect(readPlace(writePlace(4), 10)).toBe(4)
    for (const hash of ['', '#step=0', '#step=11', '#step=x', '#step=1e1'])
      expect(readPlace(hash, 10)).toBeNull()
  })
})
