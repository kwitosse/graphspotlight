import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

const root = new URL('../', import.meta.url)

function mebibytes(source: string, pattern: RegExp): number {
  const match = pattern.exec(source)
  if (!match) throw new Error(`Limit not found: ${pattern}`)
  return Number(match[1])
}

describe('site size limit', () => {
  it('is the same in site:check and the deploy receiver', async () => {
    const check = await readFile(
      new URL('scripts/check-site.mjs', root),
      'utf8'
    )
    const receiver = await readFile(new URL('deploy/receive.py', root), 'utf8')
    const checkLimit = mebibytes(
      check,
      /const SITE_LIMIT_BYTES = (\d+) \* 1024 \* 1024/
    )
    const receiverLimit = mebibytes(
      receiver,
      /^MAX_BYTES = (\d+) \* 1024 \* 1024$/m
    )
    expect(checkLimit).toBe(receiverLimit)
    expect(checkLimit).toBe(200)
  })
})
