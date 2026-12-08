import { describe, expect, it } from 'vitest'
import { collectCases } from '../apps/storybook/src/contract-runner'

describe('Storybook contract cleanup', () => {
  it('passes the finish hook to every run and awaits cleanups in reverse order', async () => {
    const events: string[] = []
    const [testCase] = collectCases(
      ({ it }) => {
        it('example', ({ onTestFinished }) => {
          events.push('test')
          onTestFinished(() => events.push('first'))
          onTestFinished(async () => {
            await Promise.resolve()
            events.push('second')
          })
        })
      },
      () => events.push('restore')
    )

    await testCase.run()
    await testCase.run()
    expect(events).toEqual([
      'test',
      'second',
      'first',
      'restore',
      'test',
      'second',
      'first',
      'restore'
    ])
  })

  it('runs remaining cleanups and restores mocks when the test and a hook fail', async () => {
    const bodyError = new Error('fixture failed')
    const cleanupError = new Error('cleanup failed')
    const events: string[] = []
    const [testCase] = collectCases(
      ({ test }) => {
        test('example', ({ onTestFinished }) => {
          onTestFinished(() => events.push('first'))
          onTestFinished(() => {
            throw cleanupError
          })
          throw bodyError
        })
      },
      () => events.push('restore')
    )

    await expect(testCase.run()).rejects.toMatchObject({
      errors: [bodyError, cleanupError]
    })
    expect(events).toEqual(['first', 'restore'])
  })

  it('still passes each fixture argument and restores after each selected variant', async () => {
    const events: string[] = []
    const [testCase] = collectCases(
      ({ it }) => {
        it.each([
          ['first', 1],
          ['second', 2]
        ] as const)('example', (name, value) => {
          events.push(name + String(value))
        })
      },
      () => events.push('restore')
    )

    await testCase.variants?.[1].run()
    await testCase.run()
    expect(events).toEqual([
      'second2',
      'restore',
      'first1',
      'restore',
      'second2',
      'restore'
    ])
  })
})
