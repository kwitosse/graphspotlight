import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import ts from 'typescript'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { compileScript, parse as parseVue } from 'vue/compiler-sfc'
import { withAnalysis } from '../examples/playground/src/analysis'
import {
  generateCode,
  installCommand,
  type Framework
} from '../examples/playground/src/code'
import { loadReader, parse } from '../examples/playground/src/parse'
import {
  nodeStyle,
  present,
  radiusFor,
  toGraph
} from '../examples/playground/src/presentation'
import { samples } from '../examples/playground/src/samples'
import {
  CONNECTIONS,
  GROUPS,
  OWN,
  listFields,
  readSettings,
  resolveSettings,
  ROUTES,
  type Settings
} from '../examples/playground/src/settings'
import {
  createShareHash,
  readDraft,
  readShareHash
} from '../examples/playground/src/share'

function show(text: string, settings: Settings = {}, dark = false) {
  const parsed = withAnalysis(parse(text), settings)
  const fields = listFields(parsed.nodes)
  const resolved = resolveSettings(settings, parsed, fields, false)
  return {
    parsed,
    resolved,
    view: present(parsed, fields, resolved, dark),
    graph: toGraph(parsed, resolved)
  }
}

beforeAll(() => loadReader('mermaid'))

describe('playground: look', () => {
  it('uses the colors and shapes of a diagram until others are chosen', () => {
    const text =
      'digraph { rankdir=LR; a [shape=box, style=filled, fillcolor="#ff0000", team=X]; b [team=Y]; a -> b [color=blue] }'
    const style = (settings: Settings) =>
      show(text, settings).graph.nodes[0]!.attributes?.['graphora:style']
    expect(show(text).resolved).toMatchObject({ shape: OWN, colorBy: OWN })
    expect(show(text).resolved.layout).toBe('layers')
    expect(style({})).toEqual({
      shape: 'square',
      fill: '#ff0000',
      stroke: '#8a94a8'
    })
    expect(style({ colorBy: 'team' })).toEqual({ shape: 'square' })
    expect(style({ colorBy: '', shape: 'circle' })).toBeUndefined()
    expect(show('a -> b', { shape: OWN, colorBy: OWN }).resolved).toMatchObject(
      { shape: 'circle', colorBy: '' }
    )
    expect(show(text).graph.edges![0]!.attributes).toBeDefined()
  })

  it('suggests a layout and a color field from the data', () => {
    expect(show('a -> b\nb -> c').resolved.layout).toBe('layers')
    expect(show('a -> b\nb -> a').resolved.layout).toBe('free')
    expect(show('a -- b').resolved.layout).toBe('free')
    expect(show('a: x=1\nb: x=2').resolved.layout).toBe('grid')
    expect(show('a: team=X\nb: team=Y').resolved.colorBy).toBe('team')
    expect(show('a: city=X\nb: city=Y').resolved.colorBy).toBe('')
  })

  it('colors groups and sizes brokers that only the edges reveal', () => {
    const text = `Ana -- Ben -- Cem -- Ana
Dora -- Emil -- Fay -- Dora
Ana -- Bridge -- Dora
Alone: x=1`
    const { parsed, view, graph } = show(text, {
      colorBy: GROUPS,
      sizeBy: ROUTES
    })
    const data = (id: string) =>
      parsed.nodes.find((node) => node.id === id)!.data
    expect(data('Ben')['Found group']).toBe('Around Ana')
    expect(data('Emil')['Found group']).toBe('Around Dora')
    expect(data('Alone')['Found group']).toBeUndefined()
    expect(Object.keys(view.colors!.values)).toEqual([
      'Around Ana',
      'Around Dora'
    ])
    const radius = (id: string) =>
      nodeStyle(
        view,
        parsed.nodes.find((node) => node.id === id)!,
        0
      ).radius!
    expect(radius('Ana')).toBeGreaterThan(radius('Ben'))
    // The copied code needs no analysis, because the results are in the data.
    const code = generateCode('react', graph, view, 'Groups')
    expect(code).toContain("'Found group': 'Around Ana'")
    expect(parse(text)).toEqual(withAnalysis(parse(text), {}))
  })

  it('keeps one color when a graph has no edges to analyze', () => {
    const { view } = show('a: x=1\nb: x=2', { colorBy: GROUPS, sizeBy: ROUTES })
    expect(view).toMatchObject({ colors: null, size: null })
  })

  it('ignores fields that the data no longer has', () => {
    const { resolved } = show('a -> b', { colorBy: 'gone', sizeBy: 'gone' })
    expect(resolved).toMatchObject({ colorBy: '', sizeBy: '' })
  })

  it('keeps the color of a group when its size changes', () => {
    const before = show('a: team=X\nb: team=Y').view.colors!.values
    const after = show('a: team=X\nb: team=Y\nc: team=Y').view.colors!.values
    expect(after).toEqual(before)
  })

  it('colors at most eight groups and handles odd values', () => {
    const rows = Array.from({ length: 12 }, (_, i) => `n${i}: team=t${i}`)
    const { view, parsed } = show(rows.join('\n'), { colorBy: 'team' })
    expect(Object.keys(view.colors!.values)).toHaveLength(8)
    expect(nodeStyle(view, parsed.nodes[11]!, 0).fill).toMatch(/^#/)
    expect(radiusFor(-5, 10)).toBe(radiusFor(0, 10))
    expect(radiusFor(10, 10)).toBeGreaterThan(radiusFor(5, 10))
  })
})

describe('playground: links', () => {
  it('returns the same draft, also with other scripts and emoji', async () => {
    for (const sample of samples) {
      const { title, text, columns, settings } = sample
      const draft = { title, text: `${text}\n# Größe 図 🦊`, columns, settings }
      const hash = await createShareHash(draft)
      expect(hash).toMatch(/^#graph=1\.[\w-]+$/)
      expect(await readShareHash(hash)).toEqual(draft)
    }
  })

  it('refuses damaged links and texts that unpack to too much', async () => {
    const draft = { title: '', text: 'a -> b', columns: {}, settings: {} }
    const hash = await createShareHash(draft)
    for (const bad of [
      '',
      '#graph=',
      '#graph=2.abc',
      hash.slice(0, -4),
      '#graph=0.e30'
    ])
      expect(await readShareHash(bad)).toBeNull()
    const bomb = await createShareHash({
      ...draft,
      text: 'a'.repeat(5_000_000)
    })
    expect(await readShareHash(bomb)).toBeNull()
  })

  it('drops unknown settings from a link', () => {
    expect(
      readSettings({
        layout: 'free',
        shape: 'url(x)',
        color: 'red;background:url(//x)',
        spacing: 1e9,
        curved: 'yes',
        other: 1
      })
    ).toEqual({ layout: 'free', spacing: 2 })
    expect(readDraft('{"text":1}')).toBeNull()
    expect(readDraft('nonsense')).toBeNull()
  })
})

describe('playground: code', () => {
  const root = path.resolve(import.meta.dirname, '..')
  let directory: string
  beforeAll(async () => {
    // Inside the repository, so that imports resolve like in the examples.
    directory = await mkdtemp(path.join(root, 'examples/playground/.code-'))
  })
  afterAll(() => rm(directory, { recursive: true, force: true }))

  const nasty = `"</script> \${x} \\ '": "it's </script>", team=\`x\`, __proto__=2
"</script> \${x} \\ '" -> b: "say 'hi'"
b: team="a \\ b", load=3`
  const cases: [string, string, Settings][] = [
    ...samples.map(
      ({ id, text, settings }) =>
        [id, text, settings] as [string, string, Settings]
    ),
    ['plain', 'a -> b', { colorBy: '' }],
    ['nasty', nasty, { colorBy: 'team', sizeBy: CONNECTIONS, layout: 'rings' }],
    [
      'large',
      Array.from({ length: 90 }, (_, i) => `n${i} -> n${i + 1}`).join('\n'),
      { layout: 'circle' }
    ]
  ]
  const frameworks: Framework[] = ['react', 'vue', 'typescript']

  it('type checks for every framework', async () => {
    const files: string[] = []
    for (const [name, text, settings] of cases) {
      const { graph, view } = show(text, settings)
      const folder = path.join(directory, name)
      await mkdir(folder)
      await writeFile(path.join(folder, 'graph.json'), JSON.stringify(graph))
      for (const framework of frameworks) {
        let code = generateCode(
          framework,
          graph,
          view,
          `T "q" </script> {x} ${name}`
        )
        if (framework === 'vue') {
          const { descriptor, errors } = parseVue(code)
          expect(errors).toEqual([])
          code = compileScript(descriptor, {
            id: name,
            inlineTemplate: true
          }).content
        }
        const file = path.join(
          folder,
          `${framework}.${framework === 'react' ? 'tsx' : 'ts'}`
        )
        await writeFile(file, code)
        files.push(file)
      }
    }
    const config = ts.getParsedCommandLineOfConfigFile(
      path.join(root, 'examples/playground/tsconfig.json'),
      { resolveJsonModule: true, noEmit: true },
      { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} }
    )!
    const program = ts.createProgram(files, config.options)
    const problems = files.flatMap((file) =>
      [
        ...program.getSyntacticDiagnostics(program.getSourceFile(file)),
        ...program.getSemanticDiagnostics(program.getSourceFile(file))
      ].map(
        ({ messageText, start }) =>
          `${path.relative(directory, file)}:${start} ${ts.flattenDiagnosticMessageText(messageText, ' ')}`
      )
    )
    expect(problems).toEqual([])
  }, 60_000)

  it('writes the data so that it reads back unchanged', async () => {
    for (const [, text, settings] of cases.slice(0, -1)) {
      const { graph, view } = show(text, settings)
      const code = generateCode('typescript', graph, view, '')
      const data = /const graph = (\{[\s\S]*?\n\})\n/.exec(code)![1]!
      const { code: script } = await import('esbuild').then(({ transform }) =>
        transform(`globalThis.__graph = ${data}`)
      )
      new Function(script)()
      expect((globalThis as Record<string, unknown>).__graph).toEqual(graph)
    }
  })

  it('names the packages that the code imports', () => {
    const { graph, view } = show(samples[0]!.text)
    for (const framework of frameworks) {
      const imported = generateCode(framework, graph, view, '').matchAll(
        /from '(@graphspotlight\/\w+)'/g
      )
      expect(installCommand(framework).split(' ').slice(2).sort()).toEqual(
        [...new Set([...imported].map(([, name]) => name))].sort()
      )
    }
  })
})
