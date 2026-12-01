import { expect, test } from '@playwright/test'

test('saved service view restores codecs, clamps camera and reports presentation errors', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=saved-service-view--restore-service-bookmark&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')

  await action('Save protocol aggregate')
  await expect(report).toContainText('"action": "aggregate"')
  expect(await data()).toMatchObject({
    visible: { nodes: ['edge', 'proxy', 'store'], selected: ['edge'] },
    saved: {
      edgeAggregation: {
        id: 'request-protocols',
        codecId: 'protocol-requests-v1',
        config: { maxEdges: 30 }
      },
      filters: [
        {
          id: 'hide-archive',
          enabled: true,
          codecId: 'hide-isolated-service-v1'
        }
      ],
      presentation: 'canvas-opacity-v1'
    },
    opacity: 0.85
  })
  expect((await data()).visible.edgeWitnesses).toContainEqual(
    expect.objectContaining({ kind: 'aggregate', count: 2 })
  )
  await action('Clear the active view')
  expect(await data()).toMatchObject({
    visible: { nodes: ['edge', 'proxy', 'store', 'archive'], selected: [] },
    opacity: 1
  })
  await action('Restore without the traffic codec')
  await expect(report).toContainText('unknown aggregation codec')
  expect((await data()).visible.nodes).toContain('archive')
  await action('Restore bookmark')
  expect(await data()).toMatchObject({
    visible: { nodes: ['edge', 'proxy', 'store'], selected: ['edge'] },
    opacity: 0.85,
    disposals: 1,
    result: {
      layoutId: 'service-chain',
      centerClamped: true,
      presentation: { opacity: 0.85 }
    }
  })
  await action('Save dependency path')
  expect(await data()).toMatchObject({
    saved: { projection: 'dependency-path' }
  })
  expect((await data()).visible.edgeWitnesses).toContainEqual(
    expect.objectContaining({
      kind: 'projection',
      vertices: ['edge', 'proxy', 'store']
    })
  )
  await action('Clear the active view')
  await action('Fail the final presentation phase')
  expect(await data()).toMatchObject({
    opacity: 1,
    disposals: 2,
    result: {
      phase: 'presentation',
      cause: expect.stringContaining('appearance could not be restored')
    }
  })
  expect((await data()).result.published).toContain('camera')
})
