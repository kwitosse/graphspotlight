import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, loadavg, totalmem } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const evidence = path.dirname(fileURLToPath(import.meta.url))
const sdk = path.join(evidence, '../candidate-main')
const requireTool = createRequire(path.join(sdk,'package.json'))
const { build, preview } = requireTool('vite')
const { chromium } = requireTool('@playwright/test')
const [consumerDir, destination, setting = 'smoke'] = process.argv.slice(2)
const root = realpathSync(consumerDir)
const provenance = JSON.parse(readFileSync(path.join(root,'provenance.json')))
const localOnly = path.join(root,'node_modules') + path.sep
for (const {name} of provenance.packages) {
  const resolved=execFileSync(process.execPath,['--input-type=module','-e','console.log(import.meta.resolve(process.argv[1]))',name],{cwd:root,encoding:'utf8'}).trim()
  assert.ok(realpathSync(fileURLToPath(resolved)).startsWith(localOnly))
}
const options = {configFile:false,root,logLevel:'error'}
await build({...options, build:{rollupOptions:{input:{
  lifecycle:path.join(root,'index.html'),
  comparison:path.join(root,'performance/renderer-comparison/index.html'),
  layouts:path.join(root,'performance/layout-comparison/index.html')
}}}})
const cpuBundle = await build({...options, build:{write:false, rollupOptions:{input:path.join(root,'cpu-only.js')}}})
const cpuModules=cpuBundle.output.filter(file=>file.type==='chunk').flatMap(file=>Object.keys(file.modules))
const cpuBaseline={
  jsBytes:cpuBundle.output.filter(file=>file.type==='chunk').reduce((n,file)=>n+Buffer.byteLength(file.code),0),
  gpuModules:cpuModules.filter(id=>/\/(renderer-webgl|layout-webgl)\//.test(id)).length,
  emittedWorkers:cpuBundle.output.filter(file=>file.fileName.includes('worker')).length
}
assert.equal(cpuBaseline.gpuModules,0)
assert.equal(cpuBaseline.emittedWorkers,0)
const server = await preview({...options,preview:{host:'127.0.0.1',port:0}})
const base = 'http://127.0.0.1:' + server.httpServer.address().port
const hardware = process.env.BROWSER_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const [viewport,full] = [{width:1280,height:800},setting === 'measure']
const warmup = full ? 3 : 1, repetitions = full ? 21 : 3
const sizeList = full ? [100,500,1000] : setting === "scale-smoke" ? [500,1000] : [100]
const frames = full ? 60 : 12
const result = {
  provenance, cpuBaseline, qualification: full ? 'Review telemetry and A/A controls before accepting' : 'Unqualified shared-host functional sample',
  node:process.version, os:execFileSync('sw_vers',['-productVersion'],{encoding:'utf8'}).trim(),
  availableRamBytes:totalmem(), cpu:cpus()[0].model, logicalCores:cpus().length,
  viewport, graphSeed:20260910, forceSeed:82, density:1.8, layoutIterations:80, warmup,repetitions,frames,
  memoryScope:'CDP per-page JS heap and backing storage; whole dedicated-browser GPU-process RSS, not GPU allocation or VRAM.',
  emittedWorkers:readdirSync(path.join(root,'dist/assets')).filter(n=>n.includes('worker')),
  load:[], rows:[], layoutSummary:[]
}
const save = () => writeFileSync(destination,JSON.stringify(result,null,2)+'\n',{mode:0o600})
function totals() {
  return cpus().reduce((p,c)=>({idle:p.idle+c.times.idle,total:p.total+Object.values(c.times).reduce((a,b)=>a+b,0)}),{idle:0,total:0})
}
let previous=totals()
function loadSample() {
  const current=totals()
  const dt=current.total-previous.total
  result.load.push({utc:new Date().toISOString(),loadavg:loadavg(),cpuBusyPercent:dt?Math.round(100*(1-(current.idle-previous.idle)/dt)):null})
  previous=current
}
loadSample()
const timer=setInterval(loadSample,1000)
let browser
try {
  browser=await chromium.launch({executablePath:hardware,headless:true})
  const connection=await browser.newBrowserCDPSession()
  const sys=await connection.send('SystemInfo.getInfo')
  result.browser=browser.version()
  result.graphics={devices:sys.gpu.devices.map(({vendorString,deviceString})=>({vendorString,deviceString})),glRenderer:sys.gpu.auxAttributes?.glRenderer,glVendor:sys.gpu.auxAttributes?.glVendor}
  const processInfo=(await connection.send('SystemInfo.getProcessInfo')).processInfo
  const gpu=processInfo.find(p=>p.type==='GPU')
  function memoryGPU() {
    if (!gpu) return null
    try {return Number(execFileSync('ps',['-p',String(gpu.id),'-o','rss='],{encoding:'utf8'}).trim())*1024}
    catch {return null}
  }
  async function pageAt(route) {
    const page=await browser.newPage({viewport,deviceScaleFactor:1})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort())
    await page.goto(base+route)
    return {page,errors}
  }
  async function withMemory(page,fn) {
    const cdp=await page.context().newCDPSession(page)
    let peak=memoryGPU()
    const interval=setInterval(()=>{const rss=memoryGPU(); if(rss!==null) peak=Math.max(peak??0,rss)},200)
    async function snap() {
      const js=await cdp.send('Runtime.getHeapUsage')
      const rss=memoryGPU()
      if(rss!==null) peak=Math.max(peak??0,rss)
      return {...js,gpuProcessRssBytes:rss}
    }
    try {
      const before=await snap(); const data=await fn(); const after=await snap()
      return {data,before,after,sampledGpuProcessPeakRssBytes:peak}
    } finally {clearInterval(interval);await cdp.detach()}
  }
  const {page:first,errors}=await pageAt('/')
  result.lifecycle=await first.evaluate(()=>window.lifecycle())
  assert.deepEqual(errors,[])
  const {renderer,layout}=result.lifecycle
  assert.equal(renderer.first.backend,'webgl')
  assert.ok(renderer.first.edgeVertices > 0)
  assert.equal(renderer.first.nodeInstances,100)
  assert.equal(renderer.afterLoss.fallbackReason,'context-lost')
  assert.equal(renderer.restored.backend,'webgl')
  assert.deepEqual(renderer.unmounted,{released:true,empty:true})
  assert.deepEqual(renderer.destroyed,{released:true,empty:true})
  assert.equal(renderer.default.backend,'canvas')
  assert.equal(renderer.disabled.fallbackReason,'webgl-unavailable')
  assert.equal(renderer.dashed.fallbackReason,'edge-dash')
  assert.equal(layout.success.report.backend,'webgl')
  assert.equal(layout.success.released,true)
  for (const [key,reason] of [['unavailable','webgl-unavailable'],['float-off','float-render-targets-unavailable'],['loss','context-lost'],['size','graph-too-large']]) {
    assert.equal(layout[key].report.backend,'cpu')
    assert.equal(layout[key].report.fallbackReason,reason)
    assert.equal(layout[key].sameCPU,true)
  }
  assert.deepEqual(layout.abort,{error:'AbortError',released:true})
  assert.match(layout.strictError,/GPU force layout unavailable: webgl-unavailable/)
  assert.doesNotMatch(renderer.info+' '+layout.success.report.renderer,/swiftshader|llvmpipe|software|basic render/i)
  const requestedGPU = (process.env.EXPECTED_GPU ?? 'Apple M1').toLowerCase()
  for (const reported of [renderer.info,layout.success.report.renderer,result.graphics.glRenderer])
    assert.ok(reported.toLowerCase().includes(requestedGPU), 'Expected hardware GPU in backend report: '+reported)
  await first.close()
  save()
  for (const n of sizeList) {
    const {page,errors}=await pageAt('/')
    for(let i=-warmup;i<repetitions;i++) {
      const backends=i%2===0?['cpuMain','cpuWorker','gpu']:['gpu','cpuWorker','cpuMain']
      for(const backend of backends) {
        const row=await withMemory(page,()=>page.evaluate(([b,n])=>window.timeLayout(b,n),[backend,n]))
        assert.equal(row.data.backend,backend==='gpu'?'webgl':backend)
        assert.equal(row.data.count,n)
        assert.equal(row.data.finite,true)
        result.rows.push({kind:'layout',n,backend,sample:i,...row})
      }
    }
    assert.deepEqual(errors,[])
    await page.close()
    for(const backend of ['cpuMain','cpuWorker','gpu']) {
      const rows=result.rows.filter(r=>r.kind==='layout'&&r.n===n&&r.backend===backend&&r.sample>=0)
      const times=rows.map(r=>r.data.elapsedMs).sort((a,b)=>a-b)
      const hashes=new Set(rows.map(r=>r.data.positionHash))
      assert.equal(hashes.size,1)
      result.layoutSummary.push({n,backend,samples:times.length,p50:times[Math.ceil(times.length/2)-1],p95:times[Math.ceil(times.length*0.95)-1],positionHash:rows[0].data.positionHash})
    }
    save()
    for(let i=-warmup;i<repetitions;i++) {
      const backends=i%2===0?['canvas','webgl']:['webgl','canvas']
      for(const backend of backends) {
        const {page,errors}=await pageAt('/performance/renderer-comparison/index.html?renderer='+backend+'&nodes='+n+'&density=1.8&frames='+frames+'&seed=20260910&layout=main')
        await page.locator('#graph[data-ready="true"]').waitFor({timeout:90000})
        const row=await withMemory(page,async()=>{
          await page.getByRole('button',{name:'Run render workload'}).click()
          await page.locator('#graph[data-workload-ready="true"]').waitFor({timeout:90000})
          return page.evaluate(()=>window.__GRAPHORA_RENDERER_COMPARISON__)
        })
        assert.equal(row.data.backend,backend)
        assert.equal(row.data.fixture.seed,20260910)
        assert.deepEqual(errors,[])
        result.rows.push({kind:'renderer',n,backend,sample:i,...row})
        await page.close()
      }
    }
    save()
  }
  assert.ok(result.emittedWorkers.some(n=>n.includes('force-worker')))
  result.status='passed'
} catch (e) {result.error=String(e);throw e}
finally {
  clearInterval(timer)
  loadSample()
  save()
  if(browser) await browser.close()
  await new Promise(resolve=>server.httpServer.close(resolve))
}
