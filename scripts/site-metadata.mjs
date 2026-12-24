import { readFileSync } from 'node:fs'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'
import { siteIcons } from './site-icons.mjs'

const configuredOrigin = new URL(
  process.env.GRAPHSPOTLIGHT_SITE_ORIGIN ?? 'https://graphspotlight.invalid'
)
if (
  configuredOrigin.protocol !== 'https:' ||
  configuredOrigin.username ||
  configuredOrigin.password ||
  configuredOrigin.pathname !== '/' ||
  configuredOrigin.search ||
  configuredOrigin.hash
)
  throw new Error('GRAPHSPOTLIGHT_SITE_ORIGIN must be a bare HTTPS origin')
export const SITE_ORIGIN = configuredOrigin.origin
// Keep social cards in sync with the dimensions of each rendered PNG.
function socialCard(name, alt) {
  const source = 'scripts/site-social-' + name + '.png'
  const png = readFileSync(new URL('../' + source, import.meta.url))
  return {
    source,
    path: '/social/' + name + '.png',
    alt,
    width: String(png.readUInt32BE(16)),
    height: String(png.readUInt32BE(20))
  }
}

const galleryCard = socialCard(
  'gallery',
  'GraphSpotlight shows the way from jest to chalk among 269 npm packages'
)
const workspaceCard = socialCard(
  'dependency-explorer',
  'GraphSpotlight workspace package dependency graph'
)
const rootDocs = new Set([
  'index.html',
  'project-status.html',
  'roadmap.html',
  'troubleshooting.html',
  'contributing.html',
  'releases.html',
  'changelog.html'
])

// The index and the posts. Embedded demos sit one level deeper.
function isBlogPage(file) {
  return /^blog\/(?:[a-z0-9-]+\/)?index\.html$/.test(file)
}

export function isPublicHtml(file) {
  if (
    file
      .split('/')
      .some(
        (part) =>
          part.startsWith('.') ||
          ['evidence', 'source', 'raw', 'private'].includes(part)
      )
  )
    return false
  return (
    file === 'index.html' ||
    file === 'gallery/index.html' ||
    file === 'storybook/index.html' ||
    file === 'playground/index.html' ||
    file === 'templates/index.html' ||
    isBlogPage(file) ||
    /^docs\/[a-zA-Z0-9_./-]+\.html$/.test(file) ||
    /^(?:vanilla|react|vue|performance|geo-maplibre)\/[a-zA-Z0-9_/-]+\/index\.html$/.test(
      file
    )
  )
}

export function isSitemapRoute(file) {
  if (!isPublicHtml(file)) return false
  if (
    file === 'index.html' ||
    file === 'gallery/index.html' ||
    file === 'playground/index.html' ||
    file === 'templates/index.html' ||
    file === 'storybook/index.html' ||
    isBlogPage(file)
  )
    return true
  if (!file.startsWith('docs/')) return false
  const relative = file.slice(5)
  return (
    rootDocs.has(relative) ||
    /^(?:getting-started|guides|concepts|examples)\/[a-zA-Z0-9_/-]+\.html$/.test(
      relative
    ) ||
    relative === 'api/README.html' ||
    relative === 'api/reference/index.html'
  )
}

export function canonicalFor(file) {
  const route = file === 'index.html' ? '' : file.replace(/\/index\.html$/, '/')
  return new URL(route, `${SITE_ORIGIN}/`).href
}

function escape(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function attribute(tag, name) {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
  )
  return match?.[1] ?? match?.[2]
}

function decode(value) {
  return value.replace(
    /&(?:amp|quot|lt|gt|#39);/g,
    (entity) =>
      ({ '&amp;': '&', '&quot;': '"', '&lt;': '<', '&gt;': '>', '&#39;': "'" })[
        entity
      ]
  )
}

/** `article` holds the date, topic and card of a blog post. */
export function withMetadata(html, file, article) {
  if (!isPublicHtml(file) || !/<head\b[^>]*>/i.test(html)) return html
  html = html.replace(
    /<!-- Graphora metadata -->[\s\S]*?<!-- End Graphora metadata -->\n?/g,
    ''
  )
  const title = decode(
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ||
      'GraphSpotlight'
  )
  const metas = html.match(/<meta\b[^>]*>/gi) ?? []
  const descriptionTag = metas.find(
    (tag) => attribute(tag, 'name')?.toLowerCase() === 'description'
  )
  const description = decode(
    descriptionTag ? (attribute(descriptionTag, 'content') ?? title) : title
  )
  const canonical = canonicalFor(file)
  const card =
    article?.card ??
    (file === 'gallery/index.html' || file === 'index.html'
      ? galleryCard
      : workspaceCard)
  const tags = [
    `<link rel="canonical" href="${escape(canonical)}">`,
    siteIcons,
    ...(!descriptionTag
      ? [`<meta name="description" content="${escape(description)}">`]
      : []),
    ...Object.entries({
      'og:type': article ? 'article' : 'website',
      ...(article && {
        'article:published_time': article.published,
        'article:section': article.topic
      }),
      'og:title': title,
      'og:description': description,
      'og:url': canonical,
      'og:image': `${SITE_ORIGIN}${card.path}`,
      'og:image:alt': card.alt,
      'og:image:width': card.width,
      'og:image:height': card.height
    }).map(
      ([property, content]) =>
        `<meta property="${property}" content="${escape(content)}">`
    ),
    ...Object.entries({
      'twitter:card': 'summary_large_image',
      'twitter:title': title,
      'twitter:description': description,
      'twitter:image': `${SITE_ORIGIN}${card.path}`,
      'twitter:image:alt': card.alt
    }).map(
      ([name, content]) => `<meta name="${name}" content="${escape(content)}">`
    )
  ]
  return html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, (head) => {
    const clean = head.replace(/<(?:meta|link)\b[^>]*>/gi, (tag) => {
      const key = attribute(tag, 'property') ?? attribute(tag, 'name') ?? ''
      const rel = attribute(tag, 'rel')?.toLowerCase().split(/\s+/) ?? []
      return /^(?:og:|twitter:|article:)/i.test(key) ||
        rel.includes('canonical') ||
        rel.includes('icon')
        ? ''
        : tag
    })
    return clean.replace(
      /<\/head>/i,
      `<!-- Graphora metadata -->${tags.join('\n')}\n<!-- End Graphora metadata -->\n</head>`
    )
  })
}

async function htmlFiles(directory, prefix = '') {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix + entry.name
    if (entry.isDirectory())
      files.push(
        ...(await htmlFiles(path.join(directory, entry.name), `${relative}/`))
      )
    else if (entry.isFile() && entry.name.endsWith('.html'))
      files.push(relative)
  }
  return files.sort()
}

export async function applySiteMetadata(
  output,
  libraryRoot,
  articles = new Map()
) {
  const files = await htmlFiles(output)
  await mkdir(path.join(output, 'social'), { recursive: true })
  for (const card of [galleryCard, workspaceCard])
    await cp(path.join(libraryRoot, card.source), path.join(output, card.path))
  for (const file of ['favicon.png', 'favicon.svg'])
    await cp(
      path.join(libraryRoot, 'scripts/site-' + file),
      path.join(output, file)
    )
  for (const file of files.filter(isPublicHtml)) {
    const filename = path.join(output, file)
    await writeFile(
      filename,
      withMetadata(await readFile(filename, 'utf8'), file, articles.get(file))
    )
  }
  const urls = files.filter(isSitemapRoute).map(canonicalFor)
  await writeFile(
    path.join(output, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `  <url><loc>${escape(url)}</loc></url>`).join('\n')}\n</urlset>\n`
  )
  return urls
}
