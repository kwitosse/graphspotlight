import { describe, expect, it, vi } from 'vitest'
import { publishVerifiedFamily } from '../scripts/publish-verified-family.mjs'

const core = { name: '@graphspotlight/core', integrity: 'sha512-core' }
const engine = { name: '@graphspotlight/engine', integrity: 'sha512-engine' }

describe('verified family publication', () => {
  it('resumes a partial publish using exact matches in dependency order', async () => {
    const registry = new Map([[core.name, core.integrity]])
    const publish = vi.fn(({ name, integrity }) =>
      registry.set(name, integrity)
    )
    const lookup = ({ name }: typeof core) => registry.get(name)

    await expect(
      publishVerifiedFamily([core, engine], lookup, publish)
    ).resolves.toEqual({
      published: [engine.name],
      reused: 1
    })
    expect(publish.mock.calls).toEqual([[engine]])
  })

  it('never publishes any missing package if an existing version differs', async () => {
    const publish = vi.fn()
    const lookup = ({ name }: typeof core) =>
      name === engine.name ? 'sha512-other' : undefined

    await expect(
      publishVerifiedFamily([core, engine], lookup, publish)
    ).rejects.toThrow('already exists with different registry integrity')
    expect(publish).not.toHaveBeenCalled()
  })

  it('detects a failed post-publish integrity check', async () => {
    const publish = vi.fn()
    await expect(
      publishVerifiedFamily([core], () => undefined, publish)
    ).rejects.toThrow('registry integrity verification failed')
    expect(publish.mock.calls).toEqual([[core]])
  })
})
