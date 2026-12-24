import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const blog = fileURLToPath(new URL('../blog', import.meta.url))
const slugs = await readdir(path.join(blog, 'tutorials'))

// Readers copy code from the post, so it must be the code that was tested.
it.each(slugs)('%s shows the code of its project', async (slug) => {
  const project = path.join(blog, 'tutorials', slug)
  const post = await readFile(path.join(blog, 'posts', `${slug}.md`), 'utf8')
  const blocks = [
    ...post.matchAll(/^(`{3,})[a-z]+ \[([^\]]+)\]\n([\s\S]*?)\n\1$/gm)
  ]
  expect(blocks.length).toBeGreaterThan(0)
  for (const [, , file, code] of blocks) {
    const target = path.join(project, file!)
    expect(existsSync(target), `${file} exists`).toBe(true)
    expect(await readFile(target, 'utf8'), file).toContain(code)
  }
})
