import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, writeFileSync, openSync, closeSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const [engineName, setting, destination] = process.argv.slice(2)
assert.ok(['webkit','firefox'].includes(engineName) && ['smoke','measure'].includes(setting) && destination,
  'node cross-engine.mjs webkit|firefox smoke|measure NEW-OUTPUT.json')
const consumer = realpathSync(path.join(here, '../gpu-verification/consumer'))
const req = createRequire(path.join(here, '../candidate-main/package.json'))
const browserType = req('@playwright/test')[engineName]
const esbuild = createRequire(req.resolve('vite'))('esbuild')
const provenance = JSON.parse(execFileSync('python3', [path.join(here,'verify.py'), consumer], {encoding:'utf8'}))
const probe = readFileSync(path.join(here, 'probe.mjs'), 'utf8')
const result = await esbuild.build({ absWorkingDir: consumer, stdin: { contents: probe, resolveDir: consumer, sourcefile:'probe.mjs' },
  bundle:true, platform:'browser', format:'esm', write:false, metafile:true, logLevel:'silent', target:'es2022' })
const inputs = Object.keys(result.metafile.inputs).filter(x => x !== 'probe.mjs')
assert.ok(inputs.length)
for (const file of inputs) assert.ok(realpathSync(path.resolve(consumer,file)).startsWith(consumer + '/node_modules/'), 'Unexpected bundle input ' + file)
const sdkPackages = [...new Set(inputs.flatMap(x => [...x.matchAll(/@graphspotlight\/([^/]+)\//g)].map(m => m[1])))].sort()
assert.ok(sdkPackages.includes('engine') && sdkPackages.includes('renderer'))
const program = result.outputFiles[0].text
const sha = text => createHash('sha256').update(text).digest('hex')
assert.equal(sha(probe), 'a332230d482be2dc4e7eb186a0ff637a278bb09e4317da130285b65c9723c81b', 'Changed browser-side benchmark')
assert.equal(sha(program), 'd199e5fe6698a601d8acf3b0b1241e67b413080fc27aad06e666d7b31a3c1994', 'Changed SDK browser bundle')
const cachedBinary = realpathSync(browserType.executablePath())
const revisionDirectory = cachedBinary.split('/').find(part => part.startsWith(engineName + '-'))
assert.ok(revisionDirectory)
const cachePrefix = cachedBinary.slice(0,cachedBinary.indexOf('/' + revisionDirectory + '/') + revisionDirectory.length + 2)
function cachedProcesses() {
  const raw = execFileSync('/bin/ps',['-axww','-o','pid=,ppid=,comm='],{encoding:'utf8'})
  return raw.trimEnd().split('\n').flatMap(line => {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line)
    if (!m || !m[3].startsWith(cachePrefix)) return []
    return [{pid:Number(m[1]),ppid:Number(m[2]),name:path.basename(m[3])}]
  })
}
const home = 'http://127.0.0.1:40118'
const html = '<!doctype html><meta charset=UTF-8><style>*{box-sizing:border-box}body{margin:0}#graph{width:1280px;height:800px}button{position:fixed;right:2px;top:2px}</style><main id="graph"></main><button>Apply camera burst</button><script type="module" src="/probe.mjs"></script>'
const warmups = setting === 'measure' ? 3 : 1
const repetitions = setting === 'measure' ? 21 : 2
const budgetMs = setting === 'measure' ? 180000 : 60000
const output = { status:'incomplete', engineName, revisionDirectory, inputDevice:'native macOS desktop mouse events', setting, provenance, sdkPackages, probeSha256:sha(probe), bundleSha256:sha(program),
  runnerSha256:sha(readFileSync(fileURLToPath(import.meta.url))), esbuild:esbuild.version, node:process.version,
  machine:{cpu:os.cpus()[0].model,cores:os.cpus().length,ramBytes:os.totalmem(),system:os.type(),release:os.release()},
  viewport:{ width:1280,height:800 }, warmups, repetitions, budgetMs, hostLoad:[], audits:[], rows:[] }
const out = openSync(destination, 'wx', 0o600)
const totals = () => os.cpus().reduce(([idle,total],cpu) => [idle+cpu.times.idle,total+Object.values(cpu.times).reduce((a,b)=>a+b,0)], [0,0])
let previous = totals()
const telemetry = () => {
  const current = totals(), elapsed = current[1] - previous[1]
  output.hostLoad.push({utc:new Date().toISOString(), loadavg:os.loadavg(), busyPercent:elapsed ? 100*(1-(current[0]-previous[0])/elapsed):null})
  previous = current
}
telemetry()
const timer = setInterval(telemetry,1000)
let browser, server, deadline
const redactedErrors = []
try {
  const before = new Set(cachedProcesses().map(p=>p.pid))
  server = await browserType.launchServer({headless:true, host:'127.0.0.1'})
  const browserPid = server.process().pid
  deadline = setTimeout(() => { output.budgetExpired = true; void server.close() }, budgetMs)
  browser = await browserType.connect(server.wsEndpoint())
  output.browser = browser.version()
  const page = await browser.newPage({viewport:output.viewport,deviceScaleFactor:1, serviceWorkers:'block'})
  page.on('pageerror', e => redactedErrors.push(e.message))
  await page.route('**/*', async route => {
    const url = route.request().url()
    if (url === home + '/') return route.fulfill({body:html,contentType:'text/html'})
    if (url === home + '/probe.mjs') return route.fulfill({body:program,contentType:'text/javascript'})
    return route.abort()
  })
  await page.goto(home)
  await page.waitForFunction(() => window.probe)
  const processes = cachedProcesses()
  const fresh = processes.filter(p => !before.has(p.pid))
  // WebKit XPC web processes may be launchd children. Scope evidence to the
  // exact cached distribution, new processes, and the launched browser PID.
  const rendererProcesses = fresh.filter(p => engineName === 'webkit'
    ? p.name.startsWith('com.apple.WebKit.WebContent')
    : p.name === 'plugin-container' && p.ppid === browserPid)
  output.processEvidence = { launchedBinary: path.basename(cachedBinary), browserPid, fresh, rendererProcesses }
  assert.ok(rendererProcesses.length, 'No new content process from the specified cached engine')
  output.environment = await page.evaluate(() => {
    const start = performance.now()
    let previous = start, smallestTick = Infinity
    while (performance.now() - start < 20) {
      const now = performance.now()
      if (now > previous) smallestTick = Math.min(smallestTick, now - previous)
      previous = now
    }
    return { userAgent:navigator.userAgent, platform:navigator.platform, timerObservedTickMs:Number.isFinite(smallestTick)?smallestTick:null,
      secureContext:isSecureContext, inner:[innerWidth,innerHeight], maxTouchPoints:navigator.maxTouchPoints }
  })
  assert.match(output.environment.userAgent, engineName === 'webkit' ? /AppleWebKit/ : /Firefox\//)
  assert.deepEqual(output.environment.inner, [1280,800])
  output.fixture = await page.evaluate(() => window.probe.info())
  assert.equal(output.fixture.fixtureSha256, '05ef1f19ec0aac2c6a1a8ebc3b8f1d26bb8812dba29c109f412016a4701d4a81')
  assert.deepEqual([output.fixture.nodes, output.fixture.edges, output.fixture.labels, output.fixture.dpr], [1000,1935,394,1])
  // Within-engine A/A checks make the pixel evidence interpretable even when
  // font rasterization or privacy protections differ between browser engines.
  await page.evaluate(() => window.probe.setup('structure-only',false))
  await page.getByRole('button').click()
  await page.evaluate(() => window.buttonFrame)
  const structureControl = await page.evaluate(() => window.probe.audit())
  await page.evaluate(() => window.probe.destroy())
  output.structurePixelControl = { rgbaSha256:structureControl.rgbaSha256, canvas:structureControl.canvas }
  const modes = ['structure-only','auto','off']
  for (const mode of modes) {
    await page.evaluate(mode => window.probe.setup(mode,false),mode)
    await page.getByRole('button').click()
    const frame = await page.evaluate(() => window.buttonFrame)
    assert.equal(await page.evaluate(() => window.buttonTrusted),true)
    const audit = await page.evaluate(() => window.probe.audit())
    if (mode === 'structure-only') {
      assert.equal(audit.rgbaSha256, structureControl.rgbaSha256, 'Unstable structure-only A/A within this browser')
      assert.deepEqual(audit.canvas,structureControl.canvas)
    }
    await page.mouse.click(audit.hitPoint.x,audit.hitPoint.y)
    assert.deepEqual(await page.evaluate(() => window.probe.lastInput()),{trusted:true,type:'node',id:500})
    await page.mouse.click(2,2)
    assert.deepEqual(await page.evaluate(() => window.probe.lastInput()),{trusted:true,type:'canvas',id:null})
    await page.evaluate(() => window.probe.destroy())
    output.audits.push({mode,...audit,frame,trustedCamera:true,trustedHit:500,trustedMiss:true,destroyed:true})
  }
  // Six orders counterbalance startup, neighboring arms and clock drift.
  const orders = [[0,1,2],[2,1,0],[1,2,0],[0,2,1],[2,0,1],[1,0,2]]
  for (let round = -warmups; round < repetitions; round++) {
    for (const profile of (round % 2 ? [true,false] : [false,true])) {
      for (const index of orders[(round+warmups) % orders.length]) {
        const mode = modes[index]
        const row = await page.evaluate(async ({mode,profile,round}) => {
          await window.probe.setup(mode,profile)
          try { return await window.probe.burst(round) } finally { window.probe.destroy() }
        }, { mode, profile, round })
        output.rows.push({warmup:round<0,round,mode,profile,...row})
      }
    }
  }
  assert.deepEqual(await page.evaluate(() => window.probe.info()), output.fixture)
  assert.deepEqual(redactedErrors,[])
  assert.equal(output.rows.length,(warmups+repetitions)*6)
  const measured = output.rows.filter(r => !r.warmup)
  function stats(xs) {
    xs.sort((a,b)=>a-b)
    const at = q => xs[Math.max(0,Math.ceil(q*xs.length)-1)]
    return { n:xs.length, median:at(.5), ...(xs.length>=20 ? {p95:at(.95)} : {}) }
  }
  output.summary = []
  for (const profile of [false,true]) {
    for (const mode of modes) {
      const sample = measured.filter(r => r.profile===profile && r.mode===mode)
      const fields = ['queueAndSnapshotMs','rendererMs','inputToRenderAfterMs',...(profile?['sceneAndEdgesMs','nodePaintMs','labelResolveAndPaintMs']:[])]
      output.summary.push({ profile, mode, ...Object.fromEntries(fields.map(key=>[key,stats(sample.map(r=>r[key]))])) })
    }
  }
  output.paired = []
  for (const p of [false,true]) {
    const keys = p ? ['labelResolveAndPaintMs','sceneAndEdgesMs'] : ['rendererMs','inputToRenderAfterMs']
    for (const mode of ['off','auto']) {
      const get = (r,m) => measured.find(x=>x.round===r && x.profile===p && x.mode===m)
      output.paired.push({ profile:p, delta:mode+' minus structure-only', ...Object.fromEntries(keys.map(k=>[
        k,stats(Array.from({length:repetitions},(_,r)=>get(r,mode)[k]-get(r,'structure-only')[k]))
      ])) })
    }
  }
  output.status = 'passed'
} catch(e) {
  output.error = String(e.message).replaceAll(here,'[evidence]').replaceAll(path.dirname(here),'[local]').replaceAll(os.homedir(),'[home]')
  process.exitCode = 1
} finally {
  clearTimeout(deadline); clearInterval(timer); telemetry()
  await browser?.close()
  await server?.close()
  writeFileSync(out,JSON.stringify(output,null,2)+'\n'); closeSync(out)
}
console.log(JSON.stringify({status:output.status,browser:output.browser,measuredRows:output.rows.filter(x=>!x.warmup).length, error:output.error}))
