import { readFile } from 'node:fs/promises'
import { URL } from 'node:url'
import { codeToHtml } from 'shiki'

const recipeSource = new URL(
  '../examples/starters/react/src/App.tsx',
  import.meta.url
)
const recipeSlot =
  /<pre\s+class="landing-recipe"([^>]*)><code><!-- landing-recipe --><\/code><\/pre>/

// The part of the starter a reader needs: the SDK imports and the component.
export function recipeExcerpt(source) {
  const excerpt =
    /^import \{ Graph \}[\s\S]*?^export default function App\(\) \{[\s\S]*?^\}$/m.exec(
      source
    )
  if (!excerpt) throw new Error('The React starter has no Graph component')
  return excerpt[0]
}

// Reads the landing excerpt from the React starter at build time, so the home
// page always shows code that the starter really runs.
export function landingRecipe() {
  return {
    name: 'graphora-landing-recipe',
    async transformIndexHtml(html) {
      if (!recipeSlot.test(html))
        throw new Error('Landing page is missing its recipe slot')
      const excerpt = recipeExcerpt(await readFile(recipeSource, 'utf8'))
      const highlighted = await codeToHtml(excerpt, {
        lang: 'tsx',
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor: false
      })
      const code = /<code>([\s\S]*)<\/code>/
        .exec(highlighted)[1]
        // Keep the orange token legible on the light recipe surface.
        .replace(/--shiki-light:#E36209/gi, '--shiki-light:#9a4405')
      return html.replace(
        recipeSlot,
        (_match, attributes) =>
          `<pre class="landing-recipe"${attributes}><code>${code}</code></pre>`
      )
    }
  }
}
