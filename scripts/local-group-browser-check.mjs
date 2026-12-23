import process from 'node:process'
import console from 'node:console'
import { URL } from 'node:url'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from '@playwright/test'
const root = resolve('dist/examples')
const output = resolve(
  process.env.GRAPHORA_GROUP_EVIDENCE ?? '/tmp/graphora-local-groups'
)
await mkdir(output, { recursive: true })
const server = createServer(async (req, res) => {
  try {
    let pathname = new URL(req.url, 'http://localhost').pathname
    if (pathname.endsWith('/')) pathname += 'index.html'
    const path = resolve(root, `.${pathname}`)
    if (!path.startsWith(root + '/')) {
      res.writeHead(403).end()
      return
    }
    const data = await readFile(path)
    res.setHeader(
      'Content-Type',
      {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json'
      }[extname(path)] ?? 'application/octet-stream'
    )
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ headless: true })
const stamp = {
  source: execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8'
  }).trim(),
  dirty:
    execFileSync('git', ['status', '--porcelain'], {
      encoding: 'utf8'
    }).trim() !== ''
}
try {
  for (const kind of ['vanilla', 'react']) {
    const page = await browser.newPage({
      viewport: { width: 1380, height: 1050 }
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(
      `http://127.0.0.1:${server.address().port}/${kind}/local-groups/`
    )
    const evidence = () =>
      page.locator('#evidence').textContent().then(JSON.parse)
    const inspect = async () => {
      await page
        .getByRole('button', { name: 'Show graph data', exact: true })
        .click()
      return evidence()
    }
    const wait = async () => {
      await page.waitForFunction(
        () =>
          !['pending', 'running', 'idle'].includes(
            JSON.parse(
              globalThis.document.querySelector('#evidence').textContent
            ).state.status
          )
      )
    }
    await page.waitForFunction(
      () =>
        globalThis.document.querySelectorAll('[data-graphora-html-node]')
          .length === 2
    )
    const initial = await inspect()
    assert.equal(
      initial.source.nodes.find((n) => n.key === 'new').position,
      null
    )
    await page
      .getByRole('button', { name: 'Open services', exact: true })
      .click()
    await wait()
    let opened = await inspect()
    assert.ok(
      ['applied', 'no-op'].includes(opened.state.status),
      JSON.stringify(opened.state)
    )
    assert.equal(opened.view.nodes.length, 4)
    assert.deepEqual(opened.source.nodes, initial.source.nodes)
    await page
      .getByRole('button', { name: 'Select Worker', exact: true })
      .click()
    const known = await inspect()
    for (let i = 0; i < 3; i++) {
      await page
        .getByRole('button', { name: 'Close services', exact: true })
        .click()
      await page
        .getByRole('button', { name: 'Open services', exact: true })
        .click()
      await wait()
      opened = await inspect()
      assert.deepEqual(opened.source, known.source)
      assert.deepEqual(opened.selection, ['b'])
      assert.deepEqual(opened.camera, known.camera)
    }
    await page
      .getByRole('button', { name: 'Open nested team', exact: true })
      .click()
    await wait()
    const nested = await inspect()
    assert.equal(nested.state.status, 'applied', JSON.stringify(nested.state))
    assert.ok(nested.source.nodes.find((n) => n.key === 'new').position)
    assert.equal(
      nested.source.nodes.find((n) => n.key === 'a').attributes.businessX,
      14
    )
    await page
      .getByRole('button', { name: 'Enlarge the API card', exact: true })
      .click()
    await page.waitForFunction(() =>
      JSON.parse(
        globalThis.document.querySelector('#evidence').textContent
      ).measurements.some((n) => n.id === 'a' && n.width >= 330)
    )
    await wait()
    const grown = await inspect()
    assert.ok(['applied', 'no-op', 'conflict'].includes(grown.state.status))
    await page
      .getByRole('button', {
        name: 'Try a card that is too large',
        exact: true
      })
      .click()
    await page.waitForFunction(
      () =>
        JSON.parse(globalThis.document.querySelector('#evidence').textContent)
          .state.reason === 'region-too-small'
    )
    const conflict = await inspect()
    assert.equal(conflict.state.status, 'conflict')
    assert.deepEqual(
      conflict.source.nodes.find((n) => n.key === 'a').position,
      initial.source.nodes.find((n) => n.key === 'a').position
    )
    assert.deepEqual(
      conflict.source.nodes.find((n) => n.key === 'outside').position,
      initial.source.nodes.find((n) => n.key === 'outside').position
    )
    assert.deepEqual(conflict.camera, initial.camera)
    await page.screenshot({
      path: resolve(output, `${kind}-conflict.png`),
      fullPage: true
    })
    await page
      .getByRole('button', { name: 'Hide a nested service', exact: true })
      .click()
    await page
      .getByRole('button', { name: 'Delete a nested service', exact: true })
      .click()
    const deleted = await inspect()
    assert.ok(!deleted.source.nodes.some((n) => n.key === 'new'))
    assert.ok(!deleted.view.nodes.some((n) => n.key === 'new'))
    assert.deepEqual(errors, [])
    console.log(
      JSON.stringify({
        ...stamp,
        kind,
        status: 'passed',
        repeatOpenClose: 3,
        nested: nested.state.status,
        resize: grown.state.status,
        oversized: conflict.state.reason,
        errors,
        screenshot: resolve(output, `${kind}-conflict.png`)
      })
    )
    await page.close()
  }
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(resolve))
}
