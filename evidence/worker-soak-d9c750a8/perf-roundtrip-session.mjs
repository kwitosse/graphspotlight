import assert from 'node:assert/strict'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from '@playwright/test'

const cycles = Number(process.argv[2] ?? 20)
assert.ok([20,120].includes(cycles))
const root = new URL('./dist/', import.meta.url)
const server = http.createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname
  if (!/^\/(graphora\.html|assets\/[\w.-]+\.js)$/.test(path)) {
    response.writeHead(404).end()
    return
  }
  try {
    const bytes = await readFile(new URL(path.slice(1), root))
    response.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : 'text/html')
    response.end(bytes)
  } catch { response.writeHead(404).end() }
})
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({viewport:{width:1280,height:800}})
  const cdp = await page.context().newCDPSession(page)
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  const workers = {force:0,echo:0,closed:0}
  page.on('worker', w => {
    if(w.url().includes('/force-worker-')) workers.force++
    else if(w.url().includes('/echo-worker-')) workers.echo++
    w.on('close',() => workers.closed++)
  })
  const started = Date.now()
  const log = data => console.log(JSON.stringify({seconds:(Date.now()-started)/1000,...data}))
  await page.goto('http://127.0.0.1:'+server.address().port+'/graphora.html?layout=worker&nodes=1000&density=3&seed=20260910')
  const phase = async name => {
    const end=Date.now()+30000
    while(Date.now()<end) {
      const result=await page.evaluate(()=>[window.__ADOPTION__.phase,window.__ADOPTION__.error])
      if(result[1]) throw Error(result[1])
      if(result[0]===name) return
      await sleep(100)
    }
    throw Error('timeout '+name)
  }
  const checkpoint = async (cycle,label) => {
    await cdp.send('HeapProfiler.collectGarbage')
    const heap = await cdp.send('Runtime.getHeapUsage')
    const dom = await cdp.send('Memory.getDOMCounters')
    const owned = await page.evaluate(()=>({canvas:document.querySelectorAll('canvas').length,children:document.querySelector('#graph').childElementCount}))
    log({cycle,label,heap,dom,owned,activeWorkers:page.workers().length,workers:{...workers}})
    return owned
  }
  log({browser:browser.version(),targetSeconds:30*cycles,periodSeconds:30})
  await phase('fixture-ready')
  await checkpoint(0,'baseline')
  let hash
  for(let cycle=1;cycle<=cycles;cycle++) {
    if(cycle>1) {
      await page.evaluate(()=>window.startCycle())
      await phase('fixture-ready')
    }
    await page.evaluate(()=>window.__ADOPTION__.start())
    await phase('measured')
    const state=await page.evaluate(()=>({fixture:window.__ADOPTION__.fixture,metrics:window.__ADOPTION__.measurements,errors:window.__ADOPTION__.details.renderErrors}))
    hash ??= state.fixture.sha256
    assert.equal(state.fixture.sha256,hash)
    assert.equal(state.errors.length,0)
    assert.equal(workers.force,cycle)
    assert.equal(workers.echo,cycle)
    assert.ok(Number.isFinite(state.metrics.requestReplayRoundTripMs) && state.metrics.requestReplayRoundTripMs >= 0)
    assert.ok(Number.isFinite(state.metrics.resultReplayRoundTripMs) && state.metrics.resultReplayRoundTripMs >= 0)
    assert.equal(state.metrics.requestTransferMs, undefined)
    assert.equal(state.metrics.resultTransferMs, undefined)
    assert.equal(state.metrics.layoutWorkerDerivedMs, undefined)
    log({cycle,hash,layoutMs:state.metrics.layoutTotalMs,requestRoundTripMs:state.metrics.requestReplayRoundTripMs,resultRoundTripMs:state.metrics.resultReplayRoundTripMs})
    if((cycle === 1 || cycle % 5 === 0)) await checkpoint(cycle,'mounted')
    await sleep(Math.max(0,started+(cycle*30-5)*1000-Date.now()))
    await page.evaluate(()=>window.__ADOPTION__.dispose())
    await sleep(250)
    const owned=await checkpoint(cycle,'disposed')
    assert.equal(owned.children,0)
    assert.equal(owned.canvas,0)
    assert.equal(page.workers().length,0)
    assert.equal(workers.closed,cycle*2)
    assert.equal(errors.length,0)
    await sleep(Math.max(0,started+cycle*30000-Date.now()))
  }
  log({complete:true,workers,errors})
} finally { await browser?.close(); server.close() }
