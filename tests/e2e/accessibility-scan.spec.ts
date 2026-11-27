import AxeBuilder from '@axe-core/playwright'
import { writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/**
 * WEB-16 (#167): automated axe-core scan of the five website entry points in
 * light and dark, including WCAG AA colour contrast. This is the automated
 * half of the acceptance; the named manual keyboard check lives in
 * docs/guides/accessibility-review.md and real screen-reader / device
 * evidence stays a separate human step.
 */

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const evidence = process.env.GRAPHORA_A11Y_EVIDENCE

interface Entry {
  readonly name: string
  readonly path: string
  readonly ready: (page: Page) => Promise<void>
}

const entries: readonly Entry[] = [
  {
    name: 'landing',
    path: '/gallery/',
    ready: async (page) => {
      await expect(page.locator('#hero-graph')).toHaveAttribute(
        'data-ready',
        'true'
      )
    }
  },
  {
    name: 'gallery',
    path: '/gallery/?q=layout#examples',
    ready: async (page) => {
      await expect(page.locator('[data-example-id]').first()).toBeVisible()
    }
  },
  {
    name: 'docs',
    path: '/docs/',
    ready: async (page) => {
      await expect(page.locator('main h1').first()).toBeVisible()
    }
  },
  {
    name: 'explorer',
    path: '/react/explorer/',
    ready: async (page) => {
      await expect(page.locator('canvas')).toBeVisible()
    }
  },
  {
    name: 'playground',
    path: '/vanilla/csv-import/',
    ready: async (page) => {
      await expect(page.locator('#status')).toHaveText(
        'Imported 3 nodes and 2 edges.'
      )
    }
  }
]

for (const scheme of ['light', 'dark'] as const) {
  for (const entry of entries) {
    test(`axe finds no WCAG A/AA violations on ${entry.name} (${scheme})`, async ({
      page
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto(entry.path)
      await entry.ready(page)
      // The shell follows the system preference; VitePress marks html.dark.
      if (entry.name === 'docs')
        await expect(page.locator('html')).toHaveClass(
          scheme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/
        )
      else
        await expect(page.locator('html')).toHaveAttribute(
          'data-graphora-theme',
          scheme
        )

      const results = await new AxeBuilder({ page }).withTags(tags).analyze()
      const violations = results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        targets: violation.nodes.map((node) => node.target.join(' ')),
        summary: violation.nodes[0]?.failureSummary
      }))
      if (evidence)
        await writeFile(
          `${evidence}/${entry.name}-${scheme}.json`,
          JSON.stringify(
            {
              path: entry.path,
              scheme,
              axe: results.testEngine.version,
              passes: results.passes.length,
              incomplete: results.incomplete.map((item) => item.id),
              violations
            },
            null,
            2
          ) + '\n'
        )
      expect(violations).toEqual([])
    })
  }
}
