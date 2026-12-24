import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { compareSnapshots, createSnapshots } from '../scripts/api-snapshot.mjs'

const before = `
interface Hidden { size: number }
export interface Options extends Hidden { /** Doc. */ readonly mode?: 'b' | 'a' }
/** @experimental */
export declare class Tool {
  private secret
  protected inner: string
  /** @internal */
  hook(): void
  run(options: Options): 'x' | null
}
export declare const gone: number
export declare const props: { b: 1; a(x: 1): 1; a(x: 2): 2 }
`

function snapshots(declaration: string): Map<string, string> {
  const base = mkdtempSync(path.join(tmpdir(), 'api-snapshot-'))
  try {
    mkdirSync(path.join(base, 'packages/tool/dist'), { recursive: true })
    writeFileSync(
      path.join(base, 'packages/tool/package.json'),
      JSON.stringify({
        name: '@graphspotlight/tool',
        exports: { '.': { types: './dist/index.d.ts' } }
      })
    )
    writeFileSync(
      path.join(base, 'packages/tool/dist/index.d.ts'),
      declaration + 'export {}\n'
    )
    return createSnapshots(base)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

it('lists public members with their stability tags', () => {
  const text = snapshots(before).get('tool.api.md')
  expect(text).toContain(
    [
      '// Tool @experimental',
      'class Tool {',
      '    // @internal',
      '    hook(): void;',
      "    run(options: Options): 'x' | null;",
      '}'
    ].join('\n')
  )
  expect(text).not.toMatch(/secret|inner|Doc\./)
}, 30_000)

it('names added, removed and changed exports', () => {
  const after = before
    .replace('export declare const gone: number', '')
    .replace('run(options: Options)', 'run(options?: Options)')
    .replace('size: number', 'size: string')
    .concat('export type Added = string\n')
  expect(compareSnapshots(snapshots(before), snapshots(after))).toEqual([
    [
      'tool.api.md',
      '  removed: gone',
      '  added:   Added',
      '  changed: Tool',
      "    -     run(options: Options): 'x' | null;",
      "    +     run(options?: Options): 'x' | null;",
      '  changed: Hidden (not exported)',
      '    -     size: number;',
      '    +     size: string;'
    ].join('\n')
  ])
}, 30_000)

it('ignores comments and the order of union and object members', () => {
  const after = before
    .replace("'b' | 'a'", "'a' | 'b'")
    .replace("'x' | null", "null | 'x'")
    .replace('b: 1; a(x: 1): 1; a(x: 2): 2', 'a(x: 1): 1; a(x: 2): 2; b: 1')
    .replace('/** Doc. */', '')
  expect(compareSnapshots(snapshots(before), snapshots(after))).toEqual([])
}, 30_000)
