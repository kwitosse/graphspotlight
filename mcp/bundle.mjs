// Packs the built server for Claude Desktop, where a double click installs it.
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'

const here = (file) => fileURLToPath(new URL(file, import.meta.url))
const { version, description } = JSON.parse(
  await readFile(here('package.json'), 'utf8')
)
const folder = here('dist-bundle/graphspotlight')
await rm(here('dist-bundle'), { recursive: true, force: true })
await mkdir(folder, { recursive: true })
await cp(here('dist'), `${folder}/dist`, { recursive: true })
await cp(here('LICENSE'), `${folder}/LICENSE`)
await cp(here('icon.png'), `${folder}/icon.png`)
await writeFile(`${folder}/package.json`, '{ "type": "module" }\n')
await writeFile(
  `${folder}/manifest.json`,
  JSON.stringify(
    {
      manifest_version: '0.3',
      name: 'graphspotlight',
      display_name: 'GraphSpotlight',
      version,
      description,
      author: { name: 'GraphSpotlight contributors' },
      homepage: 'https://graphspotlight.dev',
      icon: 'icon.png',
      license: 'MIT',
      server: {
        type: 'node',
        entry_point: 'dist/cli.js',
        mcp_config: { command: 'node', args: ['${__dirname}/dist/cli.js'] }
      },
      tools: [
        { name: 'show_graph', description: 'Shows a graph in the chat' },
        { name: 'update_graph', description: 'Changes a graph' },
        { name: 'show_graph_file', description: 'Shows a graph from a file' },
        { name: 'follow_edges', description: 'Answers questions about a graph' }
      ],
      compatibility: {
        platforms: ['darwin', 'win32', 'linux'],
        runtimes: { node: '>=20' }
      }
    },
    null,
    2
  )
)
execFileSync(
  'npx',
  [
    '--yes',
    '@anthropic-ai/mcpb@2.1.2',
    'pack',
    folder,
    here(`dist-bundle/graphspotlight-${version}.mcpb`)
  ],
  { stdio: 'inherit' }
)
