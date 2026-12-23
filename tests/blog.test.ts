import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { buildBlog, loadPosts, webpSize } from '../blog/build.mjs'

const home = `<html><head><link rel="stylesheet" crossorigin href="./gallery/assets/index-abc.css"></head><body>
<header class="site-nav"><a href="./" aria-current="page">Home</a><a href="./gallery/#examples">Examples</a><a href="./blog/">Blog</a><select id="appearance"></select></header>
<footer class="site-footer"><a href="./docs/">Documentation</a><img src="./docs/brand/lockup-light.svg"></footer></body></html>`

const post = {
  title: 'Keep a graph "stable" & readable',
  description: 'One plain sentence.',
  date: '2026-12-23',
  topic: 'Layouts',
  cover: '/blog/media/first/cover.webp',
  coverAlt: 'Three connected services'
}
const body = `First paragraph with a stray <Graph> tag and {braces}.

## A heading

\`\`\`tsx [App.tsx]
const value = 1 // note
\`\`\`

![Before](/blog/media/first/wide.webp "The caption")

![Plain](/blog/media/first/wide.webp)

| A | B |
| - | - |
| 1 | 2 |

\`\`\`demo
{ "src": "/blog/demos/tiny/index.html", "title": "A tiny demo", "height": 320 }
\`\`\`

**Bold** starts this paragraph and :smile: stays text.

- **Bold** starts this item

[Docs](/docs/index.html)
`

function webp(width: number, height: number) {
  const bytes = Buffer.alloc(30)
  bytes.write('RIFF', 0, 'latin1')
  bytes.write('WEBPVP8X', 8, 'latin1')
  bytes.writeUIntLE(width - 1, 24, 3)
  bytes.writeUIntLE(height - 1, 27, 3)
  return bytes
}

let root: string
let source: string

async function write(file: string, content: string | Buffer) {
  const target = path.join(root, file)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, content)
}
function writePost(slug: string, fields: Record<string, string>, text = body) {
  const lines = Object.entries(fields).map(([key, value]) => `${key}: ${value}`)
  return write(
    `source/posts/${slug}.md`,
    `---\n${lines.join('\n')}\n---\n\n${text}`
  )
}
async function buildSite() {
  const { posts } = await loadPosts(source)
  for (const { social } of posts) await write(`source/social/${social}`, 'png')
  return buildBlog({
    source,
    demos: path.join(root, 'demos'),
    output: path.join(root, 'site'),
    home,
    origin: 'https://example.org'
  })
}
const read = (file: string) =>
  readFile(path.join(root, 'site/blog', file), 'utf8')

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'graphspotlight-blog-'))
  source = path.join(root, 'source')
  await write('source/media/first/cover.webp', webp(1600, 900))
  await write('source/media/first/wide.webp', webp(1200, 500))
  await write('source/demos/tiny/index.html', 'source')
  await write('demos/tiny/index.html', 'built')
  await writePost('first', post)
})
afterEach(() => rm(root, { recursive: true, force: true }))

it('renders a post with the shared shell, figures, code, tables and demos', async () => {
  const articles = await buildSite()
  const html = await read('first/index.html')
  expect(html).toContain('href="/gallery/assets/index-abc.css"')
  expect(html).toContain('<a href="/blog/" aria-current="location">Blog</a>')
  expect(html.match(/aria-current/g)).toHaveLength(1)
  expect(html).toContain('src="/docs/brand/lockup-light.svg"')
  expect(html).toContain('<h1>Keep a graph &quot;stable&quot; &amp; readable')
  expect(html).toContain('stray &lt;Graph&gt; tag and {braces}')
  expect(html).toMatch(
    /<figure><img [^>]*alt="Before" width="1200" height="500" loading="lazy"[^>]*><figcaption>The caption<\/figcaption><\/figure>/
  )
  expect(html).toMatch(/<figure><img [^>]*alt="Plain"[^>]*><\/figure>/)
  expect(html).not.toMatch(/<p><figure|<p>\s*<\/p>/)
  expect(html).toContain('<div class="post-code-head"><span>App.tsx</span>')
  expect(html).toMatch(/data-copy hidden/)
  expect(html).toContain('<p><strong>Bold</strong> starts this paragraph')
  expect(html).toContain(':smile: stays text')
  expect(html).not.toContain('undefined')
  expect(html).toMatch(/class="post-table"[^>]*tabindex="0"><table>/)
  expect(html).toMatch(
    /<iframe src="\/blog\/demos\/tiny\/index\.html" title="A tiny demo" height="320" loading="lazy">/
  )
  expect(html).toContain(
    '<a href="/blog/demos/tiny/index.html">Open the demo</a>'
  )
  expect(html).not.toContain('More posts')
  expect(await read('demos/tiny/index.html')).toBe('built')
  expect(articles.get('blog/first/index.html')).toMatchObject({
    published: '2026-12-23',
    topic: 'Layouts',
    card: {
      path: expect.stringMatching(/^\/blog\/social\/first-[a-f0-9]{8}\.png$/),
      alt: 'Three connected services'
    }
  })
})

it('orders posts by date, links neighbors and writes the feed', async () => {
  await writePost('older', { ...post, title: 'Older', date: '2026-11-02' })
  await writePost('newest', { ...post, title: 'Newest', date: '2027-01-05' })
  await buildSite()
  const index = await read('index.html')
  expect(
    [...index.matchAll(/<h2><a href="([^"]+)"/g)].map(([, href]) => href)
  ).toEqual(['/blog/newest/', '/blog/first/', '/blog/older/'])
  expect(index).toContain('<a href="/blog/" aria-current="page">Blog</a>')
  expect(index).toContain('datetime="2026-11-02">November 2, 2026')
  const html = await read('first/index.html')
  expect(html).toContain('<a href="/blog/older/" rel="prev">')
  expect(html).toContain('<a href="/blog/newest/" rel="next">')
  const feed = await read('feed.xml')
  expect(feed).toContain('<id>https://example.org/blog/first/</id>')
  expect(feed).toContain('Keep a graph &quot;stable&quot; &amp; readable')
  expect(feed).toContain('<updated>2027-01-05T00:00:00Z</updated>')
})

it('gives readers without JavaScript the dark product colors', async () => {
  await buildSite()
  const css = await read('style.css')
  expect(css).toMatch(
    /prefers-color-scheme: dark\) \{\n:root:not\(\[data-graphora-theme\]\) \{\s*--product-page: #/
  )
})

it.each([
  [{ title: '' }, 'field "title" is missing'],
  [{ description: 'x'.repeat(156) }, 'has 156 characters; the limit is 155'],
  [{ date: '2026-02-30' }, 'date "2026-02-30" is not a calendar date'],
  [{ date: '23.12.2026' }, 'is not a calendar date'],
  [{ author: 'Someone' }, 'unknown frontmatter field "author"'],
  [{ cover: '/blog/media/first/none.webp' }, 'does not exist'],
  [{ cover: '/blog/media/first/wide.webp' }, 'must be 16:9'],
  [{ coverAlt: '' }, 'field "coverAlt" is missing']
])('rejects the frontmatter %j', async (change, message) => {
  await writePost('first', { ...post, ...change })
  await expect(loadPosts(source)).rejects.toThrow(message)
  await expect(loadPosts(source)).rejects.toThrow('blog/posts/first.md: ')
})

it.each(['Bad_Slug', 'double--hyphen', 'demos'])(
  'rejects the slug %s',
  async (slug) => {
    await writePost(slug, post)
    await expect(loadPosts(source)).rejects.toThrow('the file name becomes')
  }
)

const demo = (fields: object) =>
  '```demo\n' +
  JSON.stringify({
    src: '/blog/demos/tiny/index.html',
    title: 'Tiny',
    height: 300,
    ...fields
  }) +
  '\n```'
it.each([
  ['![](/blog/media/first/wide.webp)', 'needs alt text'],
  ['![Alt](/blog/media/first/gone.webp)', 'does not exist'],
  ['![Alt](https://example.org/a.png)', 'must be a WebP file'],
  [demo({ src: '/blog/demos/gone/index.html' }), 'does not exist'],
  [demo({ title: ' ' }), 'needs a title'],
  [demo({ height: 20 }), 'needs a height'],
  [demo({ phoneHeight: 2000 }), 'needs a phoneHeight'],
  ['```demo\n{\n```', 'not valid JSON'],
  ['```\nplain\n```', 'needs a language'],
  ['# Second title', 'only H1']
])('rejects the body %j', async (text, message) => {
  await writePost('first', post, text)
  await expect(buildSite()).rejects.toThrow(message)
})

it('asks for the social card after a cover changes', async () => {
  await buildSite()
  await write('source/media/first/cover.webp', webp(3200, 1800))
  await expect(
    buildBlog({
      source,
      demos: undefined,
      output: path.join(root, 'site'),
      home,
      origin: 'https://example.org'
    })
  ).rejects.toThrow('run pnpm blog:social')
})

it('fails instead of publishing an empty blog', async () => {
  await rm(path.join(source, 'posts'), { recursive: true })
  await expect(loadPosts(source)).rejects.toThrow('No blog posts')
})

it('reads the size of each WebP encoding', () => {
  expect(webpSize(webp(1600, 900))).toEqual({ width: 1600, height: 900 })
  const lossless = Buffer.alloc(30)
  lossless.write('RIFF', 0, 'latin1')
  lossless.write('WEBPVP8L', 8, 'latin1')
  lossless.writeUInt32LE((899 << 14) | 1599, 21)
  expect(webpSize(lossless)).toEqual({ width: 1600, height: 900 })
  const lossy = Buffer.alloc(30)
  lossy.write('RIFF', 0, 'latin1')
  lossy.write('WEBPVP8 ', 8, 'latin1')
  lossy.writeUInt16LE(1600, 26)
  lossy.writeUInt16LE(900, 28)
  expect(webpSize(lossy)).toEqual({ width: 1600, height: 900 })
  expect(webpSize(Buffer.from('not a picture'))).toBeUndefined()
})
