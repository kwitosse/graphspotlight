import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as core from '@graphspotlight/core'
import * as editing from '@graphspotlight/editing'
import * as engine from '@graphspotlight/engine'
import * as interactions from '@graphspotlight/interactions'
import * as layouts from '@graphspotlight/layouts'
import * as react from '@graphspotlight/react'
import * as renderer from '@graphspotlight/renderer'
import {
  renderAgentDocs,
  withoutEngineRecipes
} from '../scripts/agent-docs.mjs'

const modules: Record<string, object> = {
  core,
  editing,
  engine,
  interactions,
  layouts,
  react,
  renderer
}

describe('guide for coding assistants', () => {
  it('ships the current text in every package that lists it', async () => {
    const { guides } = await renderAgentDocs()
    expect(Object.keys(guides)).toHaveLength(5)
    for (const [name, guide] of Object.entries(guides)) {
      expect(readFileSync(`packages/${name}/GUIDE.md`, 'utf8')).toBe(guide)
      expect(
        JSON.parse(readFileSync(`packages/${name}/package.json`, 'utf8')).files
      ).toContain('GUIDE.md')
    }
  })

  it('ships the current skill', async () => {
    const { guides, skill } = await renderAgentDocs()
    const folder = 'skills/graphspotlight'
    const shipped = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    expect(shipped.filter((name) => name.endsWith('.md')).sort()).toEqual(
      Object.keys(skill).sort()
    )
    for (const [name, text] of Object.entries(skill))
      expect(readFileSync(`${folder}/${name}`, 'utf8')).toBe(text)

    // The limits of agentskills.io/specification.
    const main = skill['SKILL.md']!
    const [, name, description] = /^---\nname: (.+)\ndescription: (.+)\n/.exec(
      main
    )!
    expect(name).toBe('graphspotlight')
    expect(description!.length).toBeLessThanOrEqual(1024)
    expect(description).not.toContain(': ')
    expect(main.split('\n').length).toBeLessThan(500)

    // It names only files that exist, and sends to every guide.
    for (const [, file] of main.matchAll(/\]\((?!https:)([^)]+)\)/g))
      expect(Object.keys(skill)).toContain(file)
    for (const guide of Object.keys(guides))
      expect(main).toContain(`\`${guide}/GUIDE.md\``)
    expect(main).toContain('An edge has `id`')
    expect(main).not.toContain('{{')
    expect(Object.values(guides).join()).not.toContain('<!--')
  })

  it('imports only names that the packages export', async () => {
    const { full: guide } = await renderAgentDocs()
    const imports = [
      ...guide.matchAll(
        /import (type )?\{([^}]+)\} from '@graphspotlight\/([\w-]+)'/g
      )
    ]
    expect(imports.length).toBeGreaterThan(10)
    for (const [, typeOnly, names, name] of imports) {
      if (typeOnly) continue
      for (const item of names!.split(',').map((part) => part.trim())) {
        if (item === '' || item.startsWith('type ')) continue
        // These packages need their framework's compiler to be imported.
        if (['vue', 'svelte', 'angular'].includes(name!))
          expect(
            readFileSync(`packages/${name}/src/index.ts`, 'utf8'),
            `${item} from ${name}`
          ).toMatch(new RegExp(`\\b${item}\\b`))
        else expect(modules[name!], `${item} from ${name}`).toHaveProperty(item)
      }
    }
  })

  it('keeps every guide to its own framework', async () => {
    const { full, guides } = await renderAgentDocs()
    for (const [name, guide] of Object.entries(guides)) {
      expect(guide.length).toBeLessThan(full.length)
      expect(guide).toContain('## Before you write code')
      expect(guide).toContain('### Filter nodes')
      expect(guide.includes('<script setup')).toBe(name === 'vue')
      expect(guide.includes('bind:this={view}')).toBe(name === 'svelte')
      expect(guide.includes('@Component(')).toBe(name === 'angular')
      expect(guide.includes('\nWith an engine, ')).toBe(name === 'engine')
      // Every code block is still closed.
      expect(guide.match(/^```/gm)!.length % 2).toBe(0)
    }
  })

  it('leaves out an engine recipe together with its code', () => {
    const code = '```ts\nengine.run()\n\nengine.stop()\n```'
    expect(
      withoutEngineRecipes(
        `One.\n\nWith an engine, run it:\n\n${code}\n\nTwo:\n\n${code}\n\nWithout a component, do this.\n\nThree.`
      )
    ).toBe(`One.\n\nTwo:\n\n${code}\n\nThree.`)
  })

  it('works without the repository', async () => {
    const { full, guides, index, pages, skill } = await renderAgentDocs()
    const references = Object.entries(skill).flatMap(([name, text]) =>
      name === 'SKILL.md' ? [] : [text]
    )
    for (const text of [full, index, ...Object.values(guides), ...references]) {
      expect(text).not.toMatch(/^<<< /m)
      expect(text).not.toMatch(/\]\((?!https:|#)/)
    }
    for (const page of pages) expect(existsSync(`docs/${page}.md`)).toBe(true)
  })
})
