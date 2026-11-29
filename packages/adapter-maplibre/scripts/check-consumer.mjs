import assert from 'node:assert/strict'
import console from 'node:console'
import { execFileSync } from 'node:child_process'
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import { URL, fileURLToPath, pathToFileURL } from 'node:url'
const library = fileURLToPath(new URL('../../../', import.meta.url)),
  work = await mkdtemp(path.join(tmpdir(), 'graphora-geo-consumer-'))
const run = (args, cwd) =>
  execFileSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' }
  })
try {
  const root = path.join(work, 'root'),
    modules = path.join(root, 'node_modules/@graphora')
  await mkdir(modules, { recursive: true })
  for (const name of ['core', 'adapter-maplibre']) {
    const from = path.join(library, 'packages', name),
      to = path.join(modules, name)
    await mkdir(to)
    await cp(path.join(from, 'dist'), path.join(to, 'dist'), {
      recursive: true
    })
    await cp(path.join(from, 'package.json'), path.join(to, 'package.json'))
  }
  await writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({ private: true, type: 'module' })
  )
  const require = createRequire(path.join(root, 'consumer.mjs'))
  assert.throws(() => require.resolve('maplibre-gl'), {
    code: 'MODULE_NOT_FOUND'
  })
  await writeFile(
    path.join(root, 'consumer.mts'),
    `import { resolveGeoAnchors, parseGeoSavedState, type GeoSavedState, type GeoAnchorSnapshot } from '@graphspotlight/adapter-maplibre';
declare const source: Parameters<typeof resolveGeoAnchors>[0];
const result: GeoAnchorSnapshot = resolveGeoAnchors(source, {id:'node-types', read:()=>({longitude:0,latitude:0})});
console.log(result.sourceVersion);
const checkpoint: GeoSavedState = parseGeoSavedState({version:1,sourceScopeId:'services',providerId:'local',styleId:'day',bindingId:'locations',mode:'geo',camera:{center:{longitude:0,latitude:0},zoom:0,padding:{top:0,right:0,bottom:0,left:0}}});
console.log(checkpoint.camera.zoom);
`
  )
  run(
    [
      path.join(library, 'node_modules/typescript/bin/tsc'),
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      'false',
      '--lib',
      'ES2022',
      '--types',
      'node',
      '--typeRoots',
      path.join(library, 'node_modules/@types'),
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      'consumer.mts'
    ],
    root
  )
  await writeFile(
    path.join(root, 'consumer.mjs'),
    `import assert from 'node:assert/strict';import {resolveGeoAnchors,parseGeoSavedState} from '@graphspotlight/adapter-maplibre';
assert.equal(typeof globalThis.window,'undefined');assert.equal(typeof globalThis.document,'undefined');
const value=resolveGeoAnchors({version:0,nodes:[],edges:[]},{id:'node-root',read:()=>undefined});assert.equal(value.sourceVersion,0);
const saved=parseGeoSavedState({version:1,sourceScopeId:'services',providerId:'local',styleId:'day',bindingId:'locations',mode:'geo',camera:{center:{longitude:0,latitude:0},zoom:0,padding:{top:0,right:0,bottom:0,left:0}}});assert.equal(saved.camera.zoom,0);assert.equal(Object.isFrozen(saved.camera),true);
console.log('root data import without DOM or MapLibre');`
  )
  run(['consumer.mjs'], root)
  const provider = path.join(work, 'provider'),
    providerModules = path.join(provider, 'node_modules/@graphora')
  await mkdir(providerModules, { recursive: true })
  await symlink(
    path.join(library, 'packages/adapter-maplibre'),
    path.join(providerModules, 'adapter-maplibre'),
    'dir'
  )
  await writeFile(
    path.join(provider, 'block-maplibre.mjs'),
    `export async function resolve(specifier,context,next){if(specifier==='maplibre-gl'||specifier.startsWith('maplibre-gl/'))throw Error('Unexpected provider runtime import');return next(specifier,context);}`
  )
  await writeFile(
    path.join(provider, 'consumer.mjs'),
    `import assert from 'node:assert/strict';import {createMapLibreAdapter} from '@graphspotlight/adapter-maplibre/maplibre';
assert.equal(typeof globalThis.window,'undefined');assert.equal(typeof globalThis.document,'undefined');
const adapter=createMapLibreAdapter({binding:{id:'headless',read:()=>undefined}});assert.equal(adapter.getState().status,'detached');assert.equal(adapter.getState().initialRepaints,0);adapter.dispose();adapter.renderer.destroy();
console.log('provider subpath/factory without browser globals or MapLibre imports');`
  )
  await writeFile(
    path.join(provider, 'register.mjs'),
    `import {register} from 'node:module';register('./block-maplibre.mjs',import.meta.url);`
  )
  run(
    [
      '--import',
      pathToFileURL(path.join(provider, 'register.mjs')).href,
      'consumer.mjs'
    ],
    provider
  )
  const peer = JSON.parse(
    await readFile(
      path.join(library, 'packages/adapter-maplibre/package.json'),
      'utf8'
    )
  )
  assert.equal(peer.peerDependencies['maplibre-gl'], '6.19.0')
  assert.equal(peer.peerDependenciesMeta['maplibre-gl'].optional, true)
  console.log(
    JSON.stringify({
      root: 'public copied artifact',
      module: 'NodeNext',
      lib: 'ES2022+Node types',
      skipLibCheck: false,
      rootMapLibreResolution: 'absent',
      providerRuntimeMapImports: 0,
      headlessFactory: true,
      peer: '6.19.0 optional',
      node: process.version
    })
  )
} finally {
  await rm(work, { recursive: true, force: true })
}
