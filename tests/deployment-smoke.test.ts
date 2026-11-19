import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import process from 'node:process'
import type { FullConfig, Suite } from '@playwright/test/reporter'
import full from '../playwright.config'
import smoke, { deploymentSmokeCases } from '../playwright.deployment.config'
import DeploymentSmokeReporter, {
  selectionError
} from '../scripts/deployment-smoke-reporter'

test('full artifact regression tests remain independent of public smoke selection', () => {
  expect(full.testDir).toBe('./tests/e2e')
  expect(full.grep).toBeUndefined()
  expect(full.testMatch).toBeUndefined()
  expect(smoke.testDir).toBe(full.testDir)
  const { scripts } = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8')
  )
  expect(scripts['release:check']).toContain('pnpm test:e2e:built')
  expect(scripts['release:check']).toContain('pnpm test:e2e:deployment:built')
  expect(scripts['release:check']).toContain('pnpm test:e2e:recovery')
  expect(scripts['test:e2e:built']).toBe(
    'GRAPHORA_SKIP_BUILD=1 playwright test'
  )
  expect(scripts['test:e2e']).toBe('playwright test')
})

test('publication smoke selects desktop, mobile, docs and both bindings', () => {
  expect(deploymentSmokeCases).toHaveLength(11)
  expect(new Set(deploymentSmokeCases.map(({ title }) => title)).size).toBe(11)
  const grep = smoke.grep as RegExp
  for (const { file, title } of deploymentSmokeCases) {
    expect(grep.test(`chromium ${file} example group ${title}`)).toBe(true)
    expect(grep.test(`chromium ${file} ${title} unrelated extension`)).toBe(
      false
    )
  }
  for (const title of [
    'performance example runs force layout in a real browser Worker',
    'gallery opens all examples',
    'development StrictMode replays extension setup with one active owner'
  ])
    expect(grep.test(`chromium other.spec.ts ${title}`)).toBe(false)
  expect(smoke.workers).toBe(2)
  expect(smoke.globalTimeout).toBe(180_000)
})

test('missing, renamed, duplicated and unexpected journeys fail acceptance', () => {
  expect(selectionError([...deploymentSmokeCases].reverse())).toBeUndefined()
  const [first, ...rest] = deploymentSmokeCases
  for (const actual of [
    [],
    rest,
    [...deploymentSmokeCases, first],
    [
      { ...first, title: 'renamed without updating deployment policy' },
      ...rest
    ],
    [{ ...first, file: 'different.spec.ts' }, ...rest]
  ])
    expect(selectionError(actual)).toContain('selection mismatch')
})

test('skipped and expected-failing journeys cannot make the public gate green', async () => {
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  try {
    for (const status of ['passed', 'skipped', 'failed']) {
      const reporter = new DeploymentSmokeReporter()
      const cases = deploymentSmokeCases.map(({ file, title }, index) => ({
        location: { file },
        title,
        expectedStatus: index === 0 ? status : 'passed',
        results: [{ status: index === 0 ? status : 'passed' }]
      }))
      reporter.onBegin(
        {} as FullConfig,
        {
          allTests: () => cases
        } as unknown as Suite
      )
      expect(await reporter.onEnd()).toEqual(
        status === 'passed' ? undefined : { status: 'failed' }
      )
    }
  } finally {
    stderr.mockRestore()
  }
})
