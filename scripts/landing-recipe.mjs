import { readFile } from 'node:fs/promises'
import { URL } from 'node:url'
import { codeToHtml } from 'shiki'

const recipeSource = new URL(
  '../examples/vanilla/first-graph/src/main.ts',
  import.meta.url
)
const recipePattern =
  /<pre\s+class="landing-recipe"([^>]*)><code>([\s\S]*?)<\/code><\/pre>/

// Highlights the landing excerpt at build time and numbers it with the lines
// it occupies in the real example, so the excerpt cannot drift from the source.
export function landingRecipe() {
  return {
    name: 'graphora-landing-recipe',
    async transformIndexHtml(html) {
      const match = recipePattern.exec(html)
      if (!match) return
      const excerpt = unescapeHtml(match[2])
      const source = await readFile(recipeSource, 'utf8')
      const offset = source.indexOf(excerpt)
      if (offset < 0)
        throw new Error(
          'Landing recipe is not an excerpt of first-graph main.ts'
        )
      const firstLine = source.slice(0, offset).split('\n').length
      const lastLine = firstLine + excerpt.split('\n').length - 1
      const highlighted = await codeToHtml(excerpt, {
        lang: 'ts',
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor: false
      })
      const code = /<code>([\s\S]*)<\/code>/
        .exec(highlighted)[1]
        // Keep the orange token legible on the light recipe surface.
        .replace(/--shiki-light:#E36209/gi, '--shiki-light:#9a4405')
      return html
        .replace(
          recipePattern,
          () =>
            `<pre class="landing-recipe"${match[1]} style="counter-reset: line ${firstLine - 1}"><code>${code}</code></pre>`
        )
        .replaceAll(
          '<!-- landing-recipe-lines -->',
          `lines ${firstLine}–${lastLine}`
        )
        .replaceAll('LANDING_RECIPE_LINE', String(firstLine))
    }
  }
}

function unescapeHtml(value) {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
}
