import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as core from '@graphspotlight/core'
import * as engine from '@graphspotlight/engine'
import * as interactions from '@graphspotlight/interactions'
import * as layouts from '@graphspotlight/layouts'
import * as react from '@graphspotlight/react'
import * as renderer from '@graphspotlight/renderer'
import { guidePackages, renderAgentDocs } from '../scripts/agent-docs.mjs'

const modules: Record<string, object> = {
  core,
  engine,
  interactions,
  layouts,
  react,
  renderer
}

describe('guide for coding assistants', () => {
  it('ships the current text in every package that lists it', async () => {
    const { guide } = await renderAgentDocs()
    for (const name of guidePackages) {
      expect(readFileSync(`packages/${name}/GUIDE.md`, 'utf8')).toBe(guide)
      expect(
        JSON.parse(readFileSync(`packages/${name}/package.json`, 'utf8')).files
      ).toContain('GUIDE.md')
    }
  })

  it('imports only names that the packages export', async () => {
    const { guide } = await renderAgentDocs()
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

  it('works without the repository', async () => {
    const { guide, index, pages } = await renderAgentDocs()
    for (const text of [guide, index]) {
      expect(text).not.toMatch(/^<<< /m)
      expect(text).not.toMatch(/\]\((?!https:|#)/)
    }
    for (const page of pages) expect(existsSync(`docs/${page}.md`)).toBe(true)
  })
})
