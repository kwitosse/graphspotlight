import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const recipes = ['graphology-migration.ts', 'graphology-service-graph.ts']

/** Compile the Graphology migration recipe against installed artifacts and run its roundtrip. */
export async function checkGraphologyMigration({ root, consumer, run }) {
  for (const file of recipes)
    await cp(path.join(root, 'docs/recipes', file), path.join(consumer, file))
  // The guide targets bundler-based apps (Vite), like the Sigma recipe.
  run(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--strict',
      '--module',
      'ESNext',
      '--moduleResolution',
      'Bundler',
      '--target',
      'ES2022',
      '--outDir',
      'typed-graphology',
      ...recipes
    ],
    consumer
  )
  await writeFile(
    path.join(consumer, 'graphology-probe.mjs'),
    `import assert from 'node:assert/strict';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
for(const name of ['@graphspotlight/core','@graphspotlight/adapter-graphology','graphology']) assert.ok(realpathSync(fileURLToPath(import.meta.resolve(name))).startsWith(process.cwd()+'/node_modules/'));
const {adoptGraphology,handBackToGraphology}=await import('./typed-graphology/graphology-migration.js');
const {createServiceGraph}=await import('./typed-graphology/graphology-service-graph.js');
const source=createServiceGraph();
const adopted=adoptGraphology(source);
const {graph,report}=handBackToGraphology(adopted.store);
const rows=(g)=>({nodes:g.mapNodes((key,attributes)=>({key,attributes})),edges:g.mapEdges((key,attributes,s,t,sa,ta,undirected)=>({key,s,t,undirected,attributes}))});
assert.deepEqual(rows(graph),rows(source));
assert.equal(adopted.graphAttributeKeysExcluded,2);
console.log(JSON.stringify({status:'passed',nodes:report.nodes,edges:report.edges,graphAttributeKeysExcluded:adopted.graphAttributeKeysExcluded}));`
  )
  const result = JSON.parse(
    run(process.execPath, ['graphology-probe.mjs'], consumer)
  )
  assert.equal(result.status, 'passed')
  const hash = createHash('sha256')
  for (const file of recipes)
    hash.update(await readFile(path.join(root, 'docs/recipes', file)))
  return { recipesSha256: hash.digest('hex'), result }
}
