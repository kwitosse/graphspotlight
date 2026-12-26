import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  checkCommands,
  checkExamples,
  codeBlocks,
  markdownFiles,
  repositoryBlocks
} from '../scripts/doc-examples.mjs'

const check = (text: string) => checkExamples(codeBlocks('page.md', text))
const snippet = (code: string, language = 'ts') =>
  `Text\n\n\`\`\`${language}\n${code}\n\`\`\`\n`

describe('code in the documentation', () => {
  it('fits the packages', () => {
    const blocks = repositoryBlocks()
    expect(blocks.length).toBeGreaterThan(400)
    expect(checkExamples(blocks)).toEqual([])
  }, 60_000)

  it('names only commands and packages that exist', () => {
    expect(checkCommands(repositoryBlocks())).toEqual([])
    expect(
      checkCommands(
        codeBlocks(
          'page.md',
          snippet('pnpm no-such-script\nnpm install @graphspotlight/nope', 'sh')
        )
      )
    ).toEqual([
      'page.md:4 pnpm no-such-script is not a script',
      'page.md:5 @graphspotlight/nope is not a package'
    ])
  })
})

// VitePress runs double braces in inline code as Vue. Use a code block for them.
it('keeps double braces out of inline code on the pages of the website', () => {
  const pages = markdownFiles().filter((file) => file.startsWith('docs/'))
  const found = [...pages, 'RELEASE_NOTES.md'].flatMap(
    (file) =>
      readFileSync(file, 'utf8')
        .replace(/^( *)(`{3,})[\s\S]*?^\1\2[^\S\n]*$/gm, '')
        .match(/`[^`\n]*\{\{[^`\n]*`/g)
        ?.map((code) => `${file}: ${code}`) ?? []
  )
  expect(found).toEqual([])
})

describe('the check itself', () => {
  it('finds a wrong option, a missing export and a deprecated name', () => {
    const problems = check(
      snippet(
        "import { createGridLayout, createNoLayout } from '@graphspotlight/layouts'\n" +
          "import { stale } from '../tests/fixtures/doc-examples/packages/old'\n" +
          'createGridLayout({ colums: 3 })\n' +
          'stale'
      )
    )
    expect(problems).toHaveLength(3)
    expect(problems[0]).toMatch(/^page\.md:4 .*createNoLayout/)
    expect(problems[1]).toMatch(/^page\.md:6 .*colums/)
    expect(problems[2]).toMatch(/stale is deprecated. Use `fresh`/)
  }, 60_000)

  it('asks for imports and explains unknown names', () => {
    expect(check(snippet('createGridLayout()\nloadThings()'))).toEqual([
      "page.md:4 needs an import: createGridLayout from '@graphspotlight/layouts'",
      'page.md:5 loadThings is unknown. Declare it on the page or in scripts/doc-examples/context.mjs'
    ])
  }, 60_000)

  it('accepts fragments and what earlier snippets declare', () => {
    expect(
      check(
        [
          snippet(
            "import { createGridLayout } from '@graphspotlight/layouts'\nconst grid = createGridLayout()"
          ),
          snippet('await engine.startLayout(grid).finished'),
          snippet('<Graph graph={graph} layout={grid} />', 'tsx'),
          snippet('onReady={(view) => view.getEngine()}', 'tsx'),
          snippet('const [open] = useState(false)\nreturn <p>{open}</p>', 'tsx')
        ].join('\n')
      )
    ).toEqual([])
  }, 60_000)

  it('checks the script of Vue and Svelte components', () => {
    for (const language of ['vue', 'svelte'])
      expect(
        check(
          snippet(
            `<script>\nimport { NoGraph } from '@graphspotlight/${language}'\n</script>`,
            language
          )
        )
      ).toEqual([expect.stringMatching(/^page\.md:5 .*NoGraph/)])
  }, 60_000)
})
