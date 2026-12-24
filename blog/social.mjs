// Writes the PNG that link previews show for each post, from its WebP cover.
// The file name holds a hash of the cover, so an outdated card fails the build.
import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { chromium } from '@playwright/test'
import { blogSource, loadPosts } from './build.mjs'

const directory = path.join(blogSource, 'social')
await mkdir(directory, { recursive: true })
const { posts } = await loadPosts()
const existing = await readdir(directory)
const wanted = new Set(posts.map(({ social }) => social))
for (const name of existing)
  if (!wanted.has(name)) await rm(path.join(directory, name))

const missing = posts.filter(({ social }) => !existing.includes(social))
if (missing.length) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 675 }
    })
    for (const { cover, social } of missing) {
      const image = await readFile(
        path.join(blogSource, cover.replace('/blog/', ''))
      )
      await page.setContent(
        `<style>body{margin:0}img{display:block;width:1200px;height:675px}</style><img src="data:image/webp;base64,${image.toString('base64')}">`
      )
      await page.locator('img').evaluate((element) => element.decode())
      await page.screenshot({
        path: path.join(directory, social),
        type: 'png'
      })
    }
  } finally {
    await browser.close()
  }
}
process.stdout.write(
  `${posts.length} social cards, ${missing.length} written\n`
)
