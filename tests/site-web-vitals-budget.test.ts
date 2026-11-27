import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  blockingTime,
  checkBudgets,
  cumulativeLayoutShift,
  interactionToNextPaint,
  navigationGrowth,
  percentile
} from '../scripts/site-web-vitals-budget.mjs'

describe('site web-vitals lab helpers (WEB-17 #168)', () => {
  it('uses nearest-rank percentiles and ignores missing values', () => {
    expect(percentile([5, 1, 4, 2, 3], 0.75)).toBe(4)
    expect(percentile([5, 1, 4, 2, 3], 0.5)).toBe(3)
    expect(percentile([null, 7, Number.NaN], 0.75)).toBe(7)
    expect(percentile([], 0.75)).toBeNull()
  })

  it('takes the worst CLS session window and skips shifts after input', () => {
    const shifts = [
      { startTime: 100, value: 0.05, hadRecentInput: false },
      { startTime: 600, value: 0.03, hadRecentInput: false },
      // 1.5 s gap starts a new window.
      { startTime: 2100, value: 0.02, hadRecentInput: false },
      { startTime: 2200, value: 0.5, hadRecentInput: true }
    ]
    expect(cumulativeLayoutShift(shifts)).toBe(0.08)
    // A window closes after 5 s even without a gap.
    const steady = Array.from({ length: 12 }, (_, index) => ({
      startTime: index * 900,
      value: 0.01,
      hadRecentInput: false
    }))
    expect(cumulativeLayoutShift(steady)).toBe(0.06)
    expect(cumulativeLayoutShift([])).toBe(0)
  })

  it('groups Event Timing entries per interaction for INP', () => {
    const events = [
      { interactionId: 1, duration: 40 },
      { interactionId: 1, duration: 72 },
      { interactionId: 2, duration: 24 },
      { interactionId: 0, duration: 300 }
    ]
    expect(interactionToNextPaint(events, 5)).toEqual({
      inpMs: 72,
      observedInteractions: 2,
      interactions: 5
    })
    expect(interactionToNextPaint([], 3).inpMs).toBe(0)
    // From 50 interactions on, one outlier per 50 is ignored.
    const many = Array.from({ length: 60 }, (_, index) => ({
      interactionId: index + 1,
      duration: index === 0 ? 900 : 30 + index
    }))
    expect(interactionToNextPaint(many, 60).inpMs).toBe(89)
  })

  it('sums blocking time beyond 50 ms inside the window', () => {
    const tasks = [
      { startTime: 10, duration: 120 },
      { startTime: 200, duration: 40 },
      { startTime: 400, duration: 90 },
      { startTime: 900, duration: 300 }
    ]
    expect(blockingTime(tasks, 0, 500)).toBe(110)
    expect(blockingTime(tasks)).toBe(360)
  })

  it('reports budget violations and missing values', () => {
    const route = (p75: Record<string, number | null>) => ({ p75, errors: [] })
    const results = {
      profiles: {
        mobile: {
          routes: {
            landing: route({ lcpMs: 900, cls: 0, inpMs: 60, transferBytes: 1 }),
            docs: route({ lcpMs: 2700, cls: 0, inpMs: null, transferBytes: 1 })
          }
        },
        tablet: { routes: {} }
      },
      navigation: { growth: { pageListeners: 3, pageWorkers: 0 } }
    }
    const budgets = {
      profiles: {
        mobile: {
          default: { lcpMs: 2500, cls: 0.1, inpMs: 200 },
          routes: { landing: { lcpMs: 1000 } }
        }
      },
      navigation: { pageListeners: 0, pageWorkers: 0, tabWorkers: 0 }
    }
    expect(checkBudgets(results, budgets)).toEqual([
      'mobile/docs: LCP p75 2700 > 2500',
      'mobile/docs: INP missing',
      'tablet: no budget defined',
      'navigation: pageListeners grew by 3 > 0',
      'navigation: tabWorkers missing'
    ])
  })

  it('measures growth between the first and last snapshot', () => {
    expect(
      navigationGrowth([
        { pageListeners: 61, pageWorkers: 0, cycle: 1 },
        { pageListeners: 61, pageWorkers: 0, cycle: 2 },
        { pageListeners: 64, pageWorkers: 1, cycle: 3 }
      ])
    ).toEqual({ pageListeners: 3, pageWorkers: 1, cycle: 2 })
    expect(navigationGrowth([{ pageListeners: 1 }])).toBeNull()
  })

  it('keeps the committed budgets at or below the spec targets', async () => {
    const budgets = JSON.parse(
      await readFile(
        new URL('../scripts/site-web-vitals-budgets.json', import.meta.url),
        'utf8'
      )
    )
    for (const profile of Object.values(budgets.profiles) as {
      default: Record<string, number>
      routes?: Record<string, Record<string, number>>
    }[]) {
      for (const limits of [
        profile.default,
        ...Object.values(profile.routes ?? {})
      ]) {
        if (limits.lcpMs !== undefined)
          expect(limits.lcpMs).toBeLessThanOrEqual(2500)
        if (limits.inpMs !== undefined)
          expect(limits.inpMs).toBeLessThanOrEqual(200)
        if (limits.cls !== undefined)
          expect(limits.cls).toBeLessThanOrEqual(0.1)
      }
    }
    expect(budgets.navigation).toEqual({
      pageListeners: 0,
      pageWorkers: 0,
      tabWorkers: 0
    })
  })
})
