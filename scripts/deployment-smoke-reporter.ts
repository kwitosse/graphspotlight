import { basename } from 'node:path'
import process from 'node:process'
import type {
  FullConfig,
  Reporter,
  Suite,
  TestCase
} from '@playwright/test/reporter'
import { deploymentSmokeCases } from '../playwright.deployment.config'

type Case = { file: string; title: string }

export function selectionError(actual: readonly Case[]): string | undefined {
  const keys = (cases: readonly Case[]) =>
    cases.map(({ file, title }) => `${basename(file)}: ${title}`).sort()
  if (
    JSON.stringify(keys(actual)) === JSON.stringify(keys(deploymentSmokeCases))
  )
    return undefined
  return `Deployment smoke selection mismatch: expected ${String(deploymentSmokeCases.length)} declared journeys, collected ${String(actual.length)}. Check renamed, missing, duplicated or unexpectedly selected tests.`
}

// Reporter exceptions alone need not fail Playwright. Override the final result
// explicitly, even if every accidentally reduced/changed selected test passes.
export default class DeploymentSmokeReporter implements Reporter {
  private error?: string
  private tests: TestCase[] = []

  onBegin(_config: FullConfig, suite: Suite) {
    this.tests = suite.allTests()
    this.error = selectionError(
      this.tests.map((test) => ({
        file: test.location.file,
        title: test.title
      }))
    )
  }

  async onEnd() {
    const unverified = this.tests.filter(
      (test) =>
        test.expectedStatus !== 'passed' ||
        !test.results.some((result) => result.status === 'passed')
    )
    const error =
      this.error ??
      (unverified.length
        ? `Deployment smoke journeys did not pass: ${unverified.map((test) => test.title).join(', ')}`
        : undefined)
    if (error) {
      process.stderr.write(`${error}\n`)
      return { status: 'failed' as const }
    }
  }
}
