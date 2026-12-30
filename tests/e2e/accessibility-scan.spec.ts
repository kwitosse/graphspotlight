import AxeBuilder from '@axe-core/playwright'
import { writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { firstPaint } from './support/paint.js'

/**
 * WEB-16 (#167): automated axe-core scan of the five website entry points in
 * light and dark, including WCAG AA colour contrast. This is the automated
 * half of the acceptance; the named manual keyboard check lives in
 * product/development/accessibility-review-protocol.md and real screen-reader / device
 * evidence stays a separate human step.
 */

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const evidence = process.env.GRAPHORA_A11Y_EVIDENCE

/**
 * axe reports text over gradients and icon-only controls as "incomplete"
 * instead of failing them. Measure those nodes here: the text colour against
 * every gradient stop and solid backdrop behind it (alpha composited over the
 * opaque page background), 4.5:1 for text and 3:1 for large text or
 * non-text glyphs (WCAG 1.4.3 / 1.4.11).
 */
async function undecidedContrast(page: Page, selectors: readonly string[]) {
  return page.evaluate((targets) => {
    type Rgba = [number, number, number, number]
    const parse = (value: string): Rgba[] =>
      [...value.matchAll(/rgba?\(([^)]+)\)/g)].map((match) => {
        const parts = match[1]!
          .split(/[\s,/]+/)
          .filter(Boolean)
          .map(Number)
        return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1]
      })
    const over = (top: Rgba, bottom: Rgba): Rgba => {
      const a = top[3] + bottom[3] * (1 - top[3])
      if (a === 0) return [0, 0, 0, 0]
      return [0, 1, 2]
        .map(
          (i) => (top[i]! * top[3] + bottom[i]! * bottom[3] * (1 - top[3])) / a
        )
        .concat(a) as Rgba
    }
    const luminance = ([r, g, b]: Rgba) =>
      [r, g, b]
        .map((channel) => channel / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0)
    const ratio = (a: Rgba, b: Rgba) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (hi! + 0.05) / (lo! + 0.05)
    }
    return targets.map((selector) => {
      const element = document.querySelector(selector)!
      const style = getComputedStyle(element)
      // Collect backdrop layers from the element outwards.
      const layers: Rgba[][] = []
      for (
        let node: Element | null = element;
        node !== null;
        node = node.parentElement
      ) {
        const own = getComputedStyle(node)
        const stops = own.backgroundImage.includes('gradient')
          ? parse(own.backgroundImage)
          : []
        const colour = parse(own.backgroundColor)
        if (stops.length > 0) layers.push(stops)
        if (colour[0] && colour[0][3] > 0) layers.push([colour[0]])
      }
      let backdrops: Rgba[] = [[255, 255, 255, 1]]
      for (const layer of layers.reverse())
        backdrops = layer.flatMap((top) =>
          backdrops.map((bottom) => over(top, bottom))
        )
      const text = parse(style.color)[0]!
      const size = Number.parseFloat(style.fontSize)
      const bold = Number(style.fontWeight) >= 700
      const glyphOnly = !/[\p{L}\p{N}]/u.test(element.textContent ?? '')
      const required =
        glyphOnly || size >= 24 || (bold && size >= 18.66) ? 3 : 4.5
      const lowest = Math.min(
        ...backdrops.map((backdrop) => ratio(over(text, backdrop), backdrop))
      )
      return { selector, ratio: Math.round(lowest * 100) / 100, required }
    })
  }, selectors)
}

interface Entry {
  readonly name: string
  readonly path: string
  readonly ready: (page: Page) => Promise<void>
  /** Demo pages without an appearance control only render light. */
  readonly lightOnly?: boolean
  /** TypeDoc puts a permalink into each collapsible heading of its template. */
  readonly typedoc?: boolean
}

const entries: readonly Entry[] = [
  {
    name: 'landing',
    path: '/',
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
      await expect(page.locator('h1').first()).toBeVisible()
    }
  },
  {
    name: 'docs-guide',
    path: '/docs/guides/layouts.html',
    ready: async (page) => {
      await expect(page.locator('.vp-doc h1').first()).toBeVisible()
    }
  },
  {
    name: 'docs-quickstart',
    path: '/docs/getting-started/react.html',
    ready: async (page) => {
      await expect(page.locator('.vp-doc h1').first()).toBeVisible()
    }
  },
  {
    name: 'docs-comparison',
    path: '/docs/compare/ogma.html',
    ready: async (page) => {
      await expect(page.locator('.vp-doc h1').first()).toBeVisible()
    }
  },
  {
    name: 'docs-catalog',
    path: '/docs/examples/',
    ready: async (page) => {
      await expect(page.locator('.example-card h3').first()).toBeVisible()
    }
  },
  {
    name: 'docs-missing',
    path: '/docs/404.html',
    ready: async (page) => {
      await expect(page.locator('#missing-page-title').first()).toBeVisible()
    }
  },
  {
    name: 'api-index',
    typedoc: true,
    path: '/docs/api/reference/index.html',
    ready: async (page) => {
      await expect(page.locator('.api-intro').first()).toBeVisible()
    }
  },
  {
    name: 'api-class',
    typedoc: true,
    path: '/docs/api/reference/classes/_graphspotlight_engine.GraphEngine.html',
    ready: async (page) => {
      await expect(page.locator('.tsd-page-title h1').first()).toBeVisible()
    }
  },
  {
    name: 'api-module',
    typedoc: true,
    path: '/docs/api/reference/modules/_graphspotlight_react.html',
    ready: async (page) => {
      await expect(page.locator('.tsd-page-title h1').first()).toBeVisible()
    }
  },
  {
    name: 'source',
    path: '/source/examples/react/explorer/src/data.ts.html',
    ready: async (page) => {
      await expect(page.locator('.source-title h1').first()).toBeVisible()
    }
  },
  {
    // Shared demo shell (header, source panel, appearance) used by gallery demos.
    name: 'demo',
    path: '/vanilla/basic/',
    lightOnly: true,
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
    }
  },
  {
    name: 'explorer',
    path: '/react/explorer/',
    ready: async (page) => {
      await expect(page.locator('canvas')).toBeVisible()
    }
  },
  ...[
    'org-chart',
    'family-tree',
    'network-plan',
    'fraud-detection',
    'company-ownership',
    'database-schema'
  ].map((id) => ({
    name: `template ${id}`,
    path: `/templates/#${id}`,
    ready: async (page: Page) => {
      await expect(page.locator('.stage canvas').first()).toBeVisible()
    }
  })),
  {
    name: 'npm-explorer',
    path: '/react/npm-explorer/',
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
    }
  },
  {
    name: 'graphify-viewer',
    path: '/react/graphify-viewer/',
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
    }
  },
  {
    name: 'repo-map',
    path: '/react/repo-map/',
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
    }
  },
  {
    name: 'agent-replay',
    path: '/react/agent-replay/',
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
    }
  },
  {
    name: 'fraud-investigation',
    path: '/react/fraud-investigation/',
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
      await expect(page.locator('.side .rows').first()).toBeVisible()
    }
  },
  {
    name: 'dbt-lineage',
    path: '/react/dbt-lineage/',
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
      await expect(page.locator('.side .rows').first()).toBeVisible()
    }
  },
  {
    name: 'npm-time-machine',
    path: '/react/npm-time-machine/',
    ready: async (page) => {
      await expect(page.locator('canvas').first()).toBeVisible()
      await expect(page.locator('.side .rows').first()).toBeVisible()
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
  for (const entry of entries.filter(
    (candidate) => scheme === 'light' || candidate.lightOnly !== true
  )) {
    test(`axe finds no WCAG A/AA violations on ${entry.name} (${scheme})`, async ({
      page
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto(entry.path)
      await entry.ready(page)
      await firstPaint(page)
      // The docs menu drops this class shortly after loading. axe would name
      // elements by it.
      await expect(page.locator('.no-transition')).toHaveCount(0)
      // The shell follows the system preference; VitePress marks html.dark.
      if (entry.name === 'docs')
        await expect(page.locator('html')).toHaveClass(
          scheme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/
        )
      else if (entry.lightOnly !== true)
        await expect(page.locator('html')).toHaveAttribute(
          'data-graphora-theme',
          scheme
        )

      const results = await new AxeBuilder({ page })
        .withTags(tags)
        .disableRules(entry.typedoc ? ['nested-interactive'] : [])
        .analyze()
      // The label of the docs search is "Search", and its name says the same.
      // Behind it the button also shows its shortcut, which is not a label.
      const found = results.violations.filter(
        ({ id, nodes }) =>
          id !== 'label-content-name-mismatch' ||
          nodes.some((node) => node.target.join(' ') !== '.DocSearch')
      )
      const violations = found.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        targets: violation.nodes.map((node) => node.target.join(' ')),
        summary: violation.nodes[0]?.failureSummary
      }))
      const contrast = await undecidedContrast(
        page,
        results.incomplete
          .filter((item) => item.id === 'color-contrast')
          .flatMap((item) => item.nodes.map((node) => node.target.join(' ')))
      )
      // Rows of a card shrink with the graph, and the zoom button enlarges them.
      // So their size at a zoom of 100 % counts.
      const isLargeRow = (target: string) =>
        page
          .locator(target)
          .evaluate(
            (element) =>
              element.matches('[data-graphspotlight-row]') &&
              (element as HTMLElement).offsetHeight >= 24
          )
      // A single sign such as + or − is no text that a name could contain.
      const isSign = (target: string) =>
        page
          .locator(target)
          .evaluate((element) => /^[^\p{L}\p{N}]$/u.test(element.textContent!))
      const undecided: { id: string; targets: string[] }[] = []
      for (const { id, nodes } of results.incomplete) {
        if (id === 'color-contrast') continue
        const targets: string[] = []
        for (const node of nodes) {
          const target = node.target.join(' ')
          if (id === 'target-size' && (await isLargeRow(target))) continue
          if (id === 'label-content-name-mismatch' && (await isSign(target)))
            continue
          targets.push(target)
        }
        if (targets.length > 0) undecided.push({ id, targets })
      }
      if (evidence)
        await writeFile(
          `${evidence}/${entry.name}-${scheme}.json`,
          JSON.stringify(
            {
              path: entry.path,
              scheme,
              axe: results.testEngine.version,
              passes: results.passes.length,
              violations,
              undecided,
              contrast
            },
            null,
            2
          ) + '\n'
        )
      expect(violations).toEqual([])
      expect(undecided).toEqual([])
      expect(contrast.filter((item) => item.ratio < item.required)).toEqual([])
    })
  }
}
