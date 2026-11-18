import { describe, expect, it, vi } from 'vitest'
import { runSupportReproduction } from '../scripts/support-reproduction/fixture.js'

describe('safe public support reproduction', () => {
  it.each([false, true])(
    'proves actual terminal ownership without network or timers (record=%s)',
    async (record) => {
      const forbidden = () => {
        throw new Error('Unexpected network or timer operation.')
      }
      vi.stubGlobal('fetch', vi.fn(forbidden))
      vi.stubGlobal('XMLHttpRequest', vi.fn(forbidden))
      vi.stubGlobal('WebSocket', vi.fn(forbidden))
      vi.stubGlobal('Image', vi.fn(forbidden))
      vi.stubGlobal('setTimeout', vi.fn(forbidden))
      vi.stubGlobal('setInterval', vi.fn(forbidden))
      vi.stubGlobal('requestAnimationFrame', vi.fn(forbidden))
      const now = vi.fn(() => 42)
      try {
        const packet = await runSupportReproduction({ record, now })
        expect(
          packet.scenarios.map((row) => [row.terminal.status, row.settled])
        ).toEqual([
          ['completed', 'resolved'],
          ['stale', 'rejected'],
          ['superseded', 'rejected'],
          ['cancelled', 'rejected'],
          ['failed', 'rejected']
        ])
        expect(packet.scenarios[1].terminal.reason).toBe('graph-changed')
        expect(packet.scenarios[2].terminal.reason).toBe('superseded')
        expect(packet.scenarios[3].terminal.reason).toBe('cancelled')
        expect(packet.phases).toEqual({
          style: 'style',
          asset: 'asset',
          layout: 'layout',
          unknown: 'unavailable'
        })
        expect(packet.diagnostics.entries.length).toBe(record ? 12 : 0)
        expect(now).not.toHaveBeenCalled()
        expect(packet.diagnostics.state.runtime.activeLayouts).toBe(0)
        const serialized = JSON.stringify(packet)
        for (const forbidden of [
          'PRIVATE',
          'credential',
          'password',
          'https://',
          'ruleId',
          'itemId',
          'layoutName',
          'runId',
          'stack',
          'message',
          'cause'
        ]) {
          expect(serialized).not.toContain(forbidden)
        }
        for (const name of [
          'fetch',
          'XMLHttpRequest',
          'WebSocket',
          'Image',
          'setTimeout',
          'setInterval',
          'requestAnimationFrame'
        ]) {
          expect(
            vi.mocked(globalThis[name as keyof typeof globalThis])
          ).not.toHaveBeenCalled()
        }
      } finally {
        vi.unstubAllGlobals()
      }
    }
  )
  it('keeps absent or malformed environment metadata explicitly unavailable', async () => {
    const packet = await runSupportReproduction({
      engineVersion: 'https://user:password@private',
      revision: 'PRIVATE-token'
    })
    expect(packet.environment).toEqual({
      runtime: 'unavailable',
      engineVersion: 'unavailable',
      revision: 'unavailable',
      metadataSource: 'application-supplied',
      browser: 'unavailable',
      os: 'unavailable'
    })
    const known = await runSupportReproduction({
      engineVersion: '0.0.0',
      revision: 'a'.repeat(40),
      runtime: 'node'
    })
    expect(known.environment).toMatchObject({
      engineVersion: '0.0.0',
      revision: 'a'.repeat(40),
      runtime: 'node'
    })
  })
})
