// Renders blog/posts/*.md into the assembled site. The build stops on any
// mistake in a post, so a broken picture or a missing field never ships.
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { createMarkdownRenderer } from 'vitepress'
import { appearanceHead } from '../scripts/product-appearance-head.mjs'

// Another folder with posts, media and social, to try the build on test posts.
export const blogSource =
  process.env.GRAPHSPOTLIGHT_BLOG_SOURCE ??
  fileURLToPath(new URL('./', import.meta.url))
const feedTitle = 'GraphSpotlight blog'
const blogDescription =
  'Practical notes on drawing, laying out and exploring graphs in web apps, with code and live demos.'

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
// These names are directories next to the posts.
const reservedSlugs = new Set(['demos', 'media', 'social'])
const fields = {
  title: 80,
  description: 155,
  date: 10,
  topic: 30,
  cover: 200,
  coverAlt: 250
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function parseFrontmatter(source, fail) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!match) fail('must start with a frontmatter block between --- lines')
  const data = {}
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue
    const [, key, raw] = line.match(/^([A-Za-z]+):\s*(.*?)\s*$/) ?? []
    if (!key) fail(`cannot read the frontmatter line "${line}"`)
    if (!(key in fields)) fail(`unknown frontmatter field "${key}"`)
    if (key in data) fail(`frontmatter field "${key}" is repeated`)
    data[key] = raw.replace(/^(["'])(.*)\1$/, '$2')
  }
  for (const [key, limit] of Object.entries(fields)) {
    if (!data[key]) fail(`frontmatter field "${key}" is missing`)
    if (data[key].length > limit)
      fail(
        `frontmatter field "${key}" has ${data[key].length} characters; the limit is ${limit}`
      )
  }
  const time = new Date(data.date + 'T00:00:00Z')
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
    Number.isNaN(time.getTime()) ||
    time.toISOString().slice(0, 10) !== data.date
  )
    fail(`date "${data.date}" is not a calendar date like 2026-12-23`)
  return { data, body: match[2] }
}

/** Pixel size from a WebP header, so pages can reserve the space. */
export function webpSize(bytes) {
  const chunk = bytes.toString('latin1', 12, 16)
  if (
    bytes.length < 30 ||
    bytes.toString('latin1', 0, 4) !== 'RIFF' ||
    bytes.toString('latin1', 8, 12) !== 'WEBP'
  )
    return undefined
  if (chunk === 'VP8X')
    return {
      width: bytes.readUIntLE(24, 3) + 1,
      height: bytes.readUIntLE(27, 3) + 1
    }
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8 ')
    return {
      width: bytes.readUInt16LE(26) & 0x3fff,
      height: bytes.readUInt16LE(28) & 0x3fff
    }
  return undefined
}

async function loadImages(source) {
  const images = new Map()
  const directory = path.join(source, 'media')
  if (!existsSync(directory)) return images
  for (const entry of await readdir(directory, { recursive: true })) {
    if (!entry.endsWith('.webp')) continue
    const bytes = await readFile(path.join(directory, entry))
    images.set('/blog/media/' + entry.split(path.sep).join('/'), {
      size: webpSize(bytes),
      hash: createHash('sha256').update(bytes).digest('hex').slice(0, 8)
    })
  }
  return images
}

function findImage(images, src, fail) {
  if (!/^\/blog\/media\/[a-z0-9/_-]+\.webp$/i.test(src))
    fail(`image "${src}" must be a WebP file below /blog/media/`)
  const image = images.get(src)
  if (!image) fail(`image "${src}" does not exist`)
  if (!image.size) fail(`image "${src}" is not a readable WebP file`)
  return image
}

/** Reads and checks every post. Newest first; the slug breaks a tie. */
export async function loadPosts(source = blogSource) {
  const directory = path.join(source, 'posts')
  const files = existsSync(directory)
    ? (await readdir(directory)).filter((name) => !name.startsWith('.'))
    : []
  if (!files.length) throw new Error(`No blog posts in ${directory}`)
  const images = await loadImages(source)
  const posts = []
  for (const file of files) {
    const fail = (message) => {
      throw new Error(`blog/posts/${file}: ${message}`)
    }
    const slug = file.replace(/\.md$/, '')
    if (slug === file) fail('only .md files belong in this folder')
    if (!slugPattern.test(slug) || slug.length > 80 || reservedSlugs.has(slug))
      fail(
        'the file name becomes the URL; use up to 80 lowercase letters, digits and single hyphens' +
          (reservedSlugs.has(slug) ? ` ("${slug}" is reserved)` : '')
      )
    const { data, body } = parseFrontmatter(
      await readFile(path.join(directory, file), 'utf8'),
      fail
    )
    const cover = findImage(images, data.cover, fail)
    if (Math.abs(cover.size.width / cover.size.height - 16 / 9) > 0.02)
      fail(`cover "${data.cover}" must be 16:9, for example 1600x900`)
    const words = body.replace(/^```[\s\S]*?^```/gm, '').match(/\S+/g) ?? []
    posts.push({
      ...data,
      slug,
      body,
      fail,
      path: `/blog/${slug}/`,
      coverSize: cover.size,
      minutes: Math.max(1, Math.round(words.length / 220)),
      social: `${slug}-${cover.hash}.png`
    })
  }
  posts.sort((a, b) =>
    a.date === b.date ? (a.slug < b.slug ? -1 : 1) : a.date < b.date ? 1 : -1
  )
  return { posts, images }
}

function renderDemo(content, source, fail) {
  let demo
  try {
    demo = JSON.parse(content)
  } catch (error) {
    fail(`a demo block is not valid JSON (${error.message})`)
  }
  const { src, title, height, phoneHeight, ...rest } = demo
  if (Object.keys(rest).length)
    fail(`a demo block has an unknown field "${Object.keys(rest)[0]}"`)
  const name = String(src).match(
    /^\/blog\/demos\/([a-z0-9-]+)\/index\.html$/
  )?.[1]
  if (!name)
    fail(`demo src "${src}" must look like /blog/demos/<name>/index.html`)
  if (!existsSync(path.join(source, 'demos', name, 'index.html')))
    fail(`demo "${src}" does not exist`)
  if (typeof title !== 'string' || !title.trim())
    fail(`demo "${src}" needs a title`)
  if (!Number.isInteger(height) || height < 200 || height > 900)
    fail(`demo "${src}" needs a height between 200 and 900`)
  if (
    phoneHeight !== undefined &&
    (!Number.isInteger(phoneHeight) || phoneHeight < 200 || phoneHeight > 900)
  )
    fail(`demo "${src}" needs a phoneHeight between 200 and 900`)
  const phone = phoneHeight ? ` style="--phone-height:${phoneHeight}px"` : ''
  return (
    `<figure class="post-demo"><iframe src="${src}" title="${escapeHtml(title)}" height="${height}"${phone} loading="lazy"></iframe>` +
    `<figcaption>${escapeHtml(title)} <a href="${src}">Open the demo</a></figcaption></figure>\n`
  )
}

async function createRenderer(source, images) {
  const md = await createMarkdownRenderer(source, {
    html: false,
    linkify: false,
    attrs: { disable: true },
    theme: { light: 'github-light', dark: 'github-dark' }
  })
  // Without any emoji defined, the rule matches empty text and prints
  // "undefined" in front of a paragraph that starts with bold text.
  md.core.ruler.disable('emoji')
  const highlightFence = md.renderer.rules.fence
  md.renderer.rules.fence = (tokens, index, options, env, self) => {
    const { info, content } = tokens[index]
    if (info.trim() === 'demo') return renderDemo(content, source, env.fail)
    const title = info.match(/\[(.+)\]/)?.[1]
    const language = info.trim().match(/^[\w-]+/)?.[0]
    if (!language) env.fail('every code block needs a language')
    const pre = highlightFence(tokens, index, options, env, self)
      .match(/<pre[\s\S]*<\/pre>/)[0]
      // This GitHub color is too faint on the ink of the code panels.
      .replace(/--shiki-dark:#6A737D/gi, '--shiki-dark:#a1adbf')
      .replace(' v-pre=""', '')
    return (
      `<div class="post-code"><div class="post-code-head"><span>${escapeHtml(title ?? language)}</span>` +
      `<button type="button" data-copy hidden>Copy<span class="sr-only"> ${escapeHtml(title ?? 'code')}</span></button></div>${pre}</div>\n`
    )
  }
  // Several tables in one post need different names.
  md.renderer.rules.table_open = (tokens, index) => {
    const number = tokens
      .slice(0, index + 1)
      .filter(({ type }) => type === 'table_open').length
    return `<div class="post-table" role="region" aria-label="Table ${number}" tabindex="0"><table>\n`
  }
  md.renderer.rules.table_close = () => '</table></div>\n'
  // A picture on its own line is a figure, not a paragraph.
  md.core.ruler.push('blog-figures', ({ tokens }) => {
    tokens.forEach((token, index) => {
      if (token.type !== 'inline' || token.children.length !== 1) return
      const [image] = token.children
      if (image.type !== 'image' || tokens[index - 1].type !== 'paragraph_open')
        return
      image.meta = { figure: true }
      tokens[index - 1].hidden = true
      tokens[index + 1].hidden = true
    })
  })
  md.renderer.rules.image = (tokens, index, options, env) => {
    const token = tokens[index]
    const src = token.attrGet('src')
    const alt = token.content.trim()
    if (!alt) env.fail(`image "${src}" needs alt text`)
    const { size } = findImage(images, src, env.fail)
    const img = `<img src="${src}" alt="${escapeHtml(alt)}" width="${size.width}" height="${size.height}" loading="lazy" decoding="async">`
    if (!token.meta?.figure) return img
    const caption = token.attrGet('title')
    return `<figure>${img}${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}</figure>\n`
  }
  return (post) => {
    const env = {
      path: path.join(source, 'posts', post.slug + '.md'),
      relativePath: post.slug + '.md',
      cleanUrls: false,
      fail: post.fail
    }
    const tokens = md.parse(post.body, env)
    if (tokens.some(({ type, tag }) => type === 'heading_open' && tag === 'h1'))
      post.fail('the title is the only H1; start headings in the text with ##')
    return md.renderer.render(tokens, md.options, env)
  }
}

/** Header, footer and stylesheet of the assembled Home page, as absolute URLs. */
export function readShell(home) {
  const absolute = (html) => html.replace(/(href|src)="\.\//g, '$1="/')
  const part = (pattern, name) => {
    const found = home.match(pattern)?.[0]
    if (!found) throw new Error('Home has no ' + name + ' for the blog to use')
    return absolute(found)
  }
  const blogLink = '<a href="/blog/">Blog</a>'
  const header = part(
    /<header class="site-nav">[\s\S]*?<\/header>/,
    'header'
  ).replace(' aria-current="page"', '')
  if (!header.includes(blogLink)) throw new Error('Missing site link: Blog')
  return {
    styles: part(/<link rel="stylesheet"[^>]*>/, 'stylesheet'),
    header: (current) =>
      header.replace(blogLink, () =>
        blogLink.replace('">', `" aria-current="${current}">`)
      ),
    footer: part(/<footer class="site-footer">[\s\S]*?<\/footer>/, 'footer')
  }
}

function page(shell, { title, description, current, main }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>${appearanceHead('blog')}</script>
<title>${escapeHtml(title)} | GraphSpotlight</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="theme-color" content="#3455ef">
${shell.styles}
<link rel="stylesheet" href="/blog/style.css">
<link rel="alternate" type="application/atom+xml" title="${feedTitle}" href="/blog/feed.xml">
<noscript><style>.appearance-controls{display:none!important}</style></noscript>
<script defer src="/blog/blog.js"></script>
</head>
<body>
<a class="skip-link" href="#content">Skip to content</a>
<div id="top" class="site-shell">
${shell.header(current)}
${main}
${shell.footer}
</div>
</body>
</html>
`
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'long',
  timeZone: 'UTC'
})

function longDate(date) {
  return `<time datetime="${date}">${dateFormat.format(new Date(date + 'T00:00:00Z'))}</time>`
}

function byline({ date, topic, minutes }) {
  return (
    `<p class="post-meta"><span>${escapeHtml(topic)}</span> ` +
    `${longDate(date)} <span>${minutes} min read</span></p>`
  )
}

function coverImage({ cover, coverSize }, alt, loading) {
  return `<img src="${cover}" alt="${escapeHtml(alt)}" width="${coverSize.width}" height="${coverSize.height}" ${loading} decoding="async">`
}

// The title link covers the whole entry, so the picture stays decorative here.
function renderEntry(post, lead) {
  return (
    `<li class="blog-entry${lead ? ' blog-lead' : ''}">` +
    `<div class="blog-cover">${coverImage(post, '', lead ? 'fetchpriority="high"' : 'loading="lazy"')}</div>` +
    `<div class="blog-summary"><h2><a href="${post.path}">${escapeHtml(post.title)}</a></h2>` +
    `<p>${escapeHtml(post.description)}</p>${byline(post)}</div></li>`
  )
}

function renderIndex(shell, posts) {
  return page(shell, {
    title: 'Blog',
    description: blogDescription,
    current: 'page',
    main: `<main id="content" class="blog-index" tabindex="-1">
<header class="blog-heading"><h1>Blog</h1><p>${blogDescription} <a href="/blog/feed.xml">Atom feed</a></p></header>
<ol class="blog-list">${posts.map((post, index) => renderEntry(post, index === 0)).join('\n')}</ol>
</main>`
  })
}

/** The sections of a rendered post, for the list next to it. */
function renderContents(content) {
  const sections = [
    ...content.matchAll(
      /<h2 id="([^"]+)"[^>]*>([\s\S]*?)<a class="header-anchor"/g
    )
  ]
  if (sections.length < 2) return ''
  const items = sections.map(
    ([, id, title]) => `<li><a href="#${id}">${title.trim()}</a></li>`
  )
  return `<nav class="post-contents" aria-labelledby="contents"><h2 id="contents">On this page</h2><ol>${items.join('')}</ol></nav>`
}

// The neighbors come first. Recent posts fill the row, so a reader who starts
// at either end still gets three.
function renderMore(posts, index) {
  const picks = [
    [posts[index - 1], ' rel="next"', 'Next post'],
    [posts[index + 1], ' rel="prev"', 'Previous post']
  ].filter(([post]) => post)
  for (const post of posts)
    if (
      picks.length < 3 &&
      post !== posts[index] &&
      !picks.some(([pick]) => pick === post)
    )
      picks.push([post, '', ''])
  if (!picks.length) return ''
  const items = picks.map(
    ([post, rel, label]) =>
      `<li><div class="blog-cover">${coverImage(post, '', 'loading="lazy"')}</div>` +
      `<p class="post-meta">${label || escapeHtml(post.topic)}</p>` +
      `<h3><a href="${post.path}"${rel}>${escapeHtml(post.title)}</a></h3></li>`
  )
  return `<nav aria-label="More posts"><ul>${items.join('')}</ul></nav>`
}

function renderPost(shell, posts, index, content) {
  const post = posts[index]
  return page(shell, {
    title: post.title,
    description: post.description,
    current: 'location',
    main: `<main id="content" class="post" tabindex="-1">
<article>
<header class="post-header"><a class="post-back" href="/blog/">All posts</a>
<h1>${escapeHtml(post.title)}</h1>
<p class="post-lede">${escapeHtml(post.description)}</p>
${byline(post)}</header>
<div class="post-cover">${coverImage(post, post.coverAlt, 'fetchpriority="high"')}</div>
<div class="post-aside">${renderContents(content)}</div>
<div class="post-body">
${content}</div>
</article>
<aside class="post-end" aria-labelledby="keep-reading">
<header><h2 id="keep-reading">Keep reading</h2>
<p>New to GraphSpotlight? Start with the <a href="/docs/getting-started/">quickstart</a> or browse the <a href="/docs/">developer guides</a>.</p></header>
${renderMore(posts, index)}
</aside>
</main>`
  })
}

function renderFeed(posts, origin) {
  const entry = (post) => `  <entry>
    <title>${escapeHtml(post.title)}</title>
    <link href="${origin}${post.path}"/>
    <id>${origin}${post.path}</id>
    <published>${post.date}T00:00:00Z</published>
    <updated>${post.date}T00:00:00Z</updated>
    <category term="${escapeHtml(post.topic)}"/>
    <summary>${escapeHtml(post.description)}</summary>
  </entry>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <title>${feedTitle}</title>
  <subtitle>${escapeHtml(blogDescription)}</subtitle>
  <link href="${origin}/blog/"/>
  <link rel="self" type="application/atom+xml" href="${origin}/blog/feed.xml"/>
  <id>${origin}/blog/</id>
  <updated>${posts[0].date}T00:00:00Z</updated>
  <author><name>GraphSpotlight</name></author>
${posts.map(entry).join('\n')}
</feed>
`
}

// Home sets its theme with a script. Without one, follow the system setting
// using the same values from product.css.
async function blogStyles() {
  const product = await readFile(
    new URL('../examples/shared/product.css', import.meta.url),
    'utf8'
  )
  const dark = product.match(
    /:root\[data-graphora-theme='dark'\] \{([\s\S]*?)\}/
  )?.[1]
  if (!dark) throw new Error('Missing dark values in product.css')
  const root = ':root:not([data-graphora-theme])'
  return (
    (await readFile(new URL('./style.css', import.meta.url), 'utf8')) +
    `
${root} { color-scheme: light dark; }
@media (prefers-color-scheme: dark) {
${root} {${dark}}
${root} .brand-signature.light { display: none; }
${root} .brand-signature.dark { display: block; }
}
`
  )
}

/**
 * Writes /blog/ into an assembled site. Returns what the page metadata needs
 * for each post, keyed by its file in the site.
 */
export async function buildBlog({
  source = blogSource,
  demos,
  output,
  home,
  origin
}) {
  const { posts, images } = await loadPosts(source)
  const render = await createRenderer(source, images)
  const rendered = posts.map((post) => render(post))
  const target = path.join(output, 'blog')
  await mkdir(path.join(target, 'social'), { recursive: true })
  const visible = {
    recursive: true,
    filter: (file) => !path.basename(file).startsWith('.')
  }
  await cp(path.join(source, 'media'), path.join(target, 'media'), visible)
  for (const post of posts) {
    const card = path.join(source, 'social', post.social)
    if (!existsSync(card))
      post.fail(
        'the social card for this cover is missing; run pnpm blog:social'
      )
    await cp(card, path.join(target, 'social', post.social))
  }
  if (rendered.some((html) => html.includes('class="post-demo"'))) {
    if (!demos || !existsSync(demos))
      throw new Error('Blog demos are not built; run pnpm blog:build:demos')
    await cp(demos, path.join(target, 'demos'), visible)
    for (const html of rendered)
      for (const [, src] of html.matchAll(/<iframe src="([^"]+)"/g))
        if (!existsSync(path.join(output, src)))
          throw new Error(`${src} is not built; run pnpm blog:build:demos`)
  }

  const shell = readShell(home)
  await writeFile(path.join(target, 'index.html'), renderIndex(shell, posts))
  for (const [index, post] of posts.entries()) {
    await mkdir(path.join(target, post.slug), { recursive: true })
    await writeFile(
      path.join(target, post.slug, 'index.html'),
      renderPost(shell, posts, index, rendered[index])
    )
  }
  await writeFile(path.join(target, 'feed.xml'), renderFeed(posts, origin))
  await writeFile(path.join(target, 'style.css'), await blogStyles())
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('./client.js', import.meta.url))],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true
  })
  await writeFile(
    path.join(target, 'blog.js'),
    Buffer.from(outputFiles[0].contents)
  )
  return new Map(
    posts.map((post) => [
      `blog/${post.slug}/index.html`,
      {
        published: post.date,
        topic: post.topic,
        card: {
          path: '/blog/social/' + post.social,
          alt: post.coverAlt,
          width: '1200',
          height: '675'
        }
      }
    ])
  )
}
