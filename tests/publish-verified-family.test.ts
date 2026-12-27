import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  checkPublishEnvironment,
  createRegistryLookup,
  prepareVerifiedFamily,
  publishVerifiedFamily
} from '../scripts/publish-verified-family.mjs'

const core = { name: '@graphspotlight/core', integrity: 'sha512-core' }
const engine = { name: '@graphspotlight/engine', integrity: 'sha512-engine' }

describe('verified family publication', () => {
  it('publishes only from the trusted workflow on its own revision', () => {
    const revision = '1'.repeat(40)
    const candidate = {
      revision,
      publicRepository: 'https://github.com/kwitosse/graphspotlight',
      installedConsumerCheck: 'artifact-evidence.json'
    }
    const env = {
      GITHUB_ACTIONS: 'true',
      ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.example.invalid',
      GITHUB_REPOSITORY: 'kwitosse/graphspotlight',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: revision
    }
    expect(() => checkPublishEnvironment(candidate, env)).not.toThrow()
    expect(() => checkPublishEnvironment(candidate, {})).toThrow(
      'trusted GitHub Actions workflow'
    )
    expect(() =>
      checkPublishEnvironment(candidate, {
        ...env,
        GITHUB_REF: 'refs/heads/topic'
      })
    ).toThrow()
    expect(() =>
      checkPublishEnvironment(candidate, {
        ...env,
        GITHUB_SHA: '2'.repeat(40)
      })
    ).toThrow('built from the workflow revision')
    expect(() =>
      checkPublishEnvironment({ ...candidate, publicRepository: null }, env)
    ).toThrow('public repository metadata')
    expect(() =>
      checkPublishEnvironment(
        { ...candidate, installedConsumerCheck: 'skipped' },
        env
      )
    ).toThrow('installed-consumer check')
  })

  it('waits for just-published versions and refuses registry errors', async () => {
    const entry = { ...core, version: '0.1.0-alpha.1' }
    const missing = () => new Response('{}', { status: 404 })
    const found = () => Response.json({ dist: { integrity: core.integrity } })
    const request = vi.fn(async () => missing())
    await expect(
      createRegistryLookup({ request, delay: 0 })(entry)
    ).resolves.toBeUndefined()
    expect(request).toHaveBeenCalledTimes(1)

    request.mockImplementationOnce(async () => missing())
    request.mockImplementationOnce(async () => found())
    await expect(
      createRegistryLookup({
        request,
        delay: 0,
        awaited: new Set([core.name])
      })(entry)
    ).resolves.toBe(core.integrity)

    request.mockImplementationOnce(
      async () => new Response('', { status: 503 })
    )
    await expect(createRegistryLookup({ request })(entry)).rejects.toThrow(
      'registry answered 503'
    )
  })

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

  it('publishes the rest when npm refuses one package, and then fails', async () => {
    const adapter = {
      name: '@graphspotlight/adapter-new',
      integrity: 'sha512-adapter',
      dependencies: [core.name]
    }
    const view = {
      name: '@graphspotlight/view',
      integrity: 'sha512-view',
      dependencies: [adapter.name]
    }
    const family = [core, adapter, view, engine]
    const registry = new Map<string, string>()
    let isAllowed = false
    const publish = vi.fn(({ name, integrity }: typeof core) => {
      if (name === adapter.name && !isAllowed) throw new Error('ENEEDAUTH')
      registry.set(name, integrity)
    })
    const lookup = ({ name }: typeof core) => registry.get(name)

    await expect(
      publishVerifiedFamily(family, lookup, publish)
    ).rejects.toThrow(`Not published: ${adapter.name}, ${view.name}.`)
    expect([...registry.keys()]).toEqual([core.name, engine.name])

    isAllowed = true
    await expect(
      publishVerifiedFamily(family, lookup, publish)
    ).resolves.toEqual({ published: [adapter.name, view.name], reused: 2 })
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

  it('checks archive metadata and binds the digest to the whole family', async () => {
    const directory = await mkdtemp(
      path.join(tmpdir(), 'graphspotlight-candidate-test-')
    )
    try {
      await mkdir(path.join(directory, 'package'))
      await mkdir(path.join(directory, 'tarballs'))
      const file = 'tarballs/test.tgz'
      const candidate = {
        revision: '1'.repeat(40),
        version: '0.1.0-alpha.0',
        distTag: 'latest',
        publishOrder: [core.name],
        packages: [{ ...core, file, version: '0.1.0-alpha.0' }]
      }
      const writeArchive = async (name: string, version: string) => {
        await writeFile(
          path.join(directory, 'package/package.json'),
          JSON.stringify({ name, version })
        )
        execFileSync('tar', ['-czf', file, 'package/package.json'], {
          cwd: directory
        })
        candidate.packages[0].integrity =
          'sha512-' +
          createHash('sha512')
            .update(await readFile(path.join(directory, file)))
            .digest('base64')
      }
      await writeArchive(engine.name, candidate.version)
      await expect(prepareVerifiedFamily(directory, candidate)).rejects.toThrow(
        'archive package name mismatch'
      )
      await writeArchive(core.name, '0.1.0-alpha.1')
      await expect(prepareVerifiedFamily(directory, candidate)).rejects.toThrow(
        'archive version mismatch'
      )
      await writeArchive(core.name, candidate.version)
      const before = await prepareVerifiedFamily(directory, candidate)
      const after = await prepareVerifiedFamily(directory, {
        ...candidate,
        revision: '2'.repeat(40)
      })
      expect(before.fingerprint).toMatch(/^[0-9a-f]{64}$/)
      expect(after.fingerprint).not.toBe(before.fingerprint)
      await expect(
        prepareVerifiedFamily(directory, {
          ...candidate,
          packages: [],
          publishOrder: []
        })
      ).rejects.toThrow('package family is empty')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
