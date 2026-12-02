import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { URL } from 'node:url'
import { createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { mitLicense } from './package-metadata.mjs'
import { pinnedPackageLicense } from './pinned-package-license.mjs'

const elkNoticePath = 'third-party/elkjs-0.12.1/SOURCE.txt'
const elkNoticeFile = new URL('./third-party/elkjs-0.12.1.txt', import.meta.url)
const elkBundleDigest =
  'b1032b7cfd2a57c54c6f0e8369d7665e19a579954f7cd20a6dae28f1912ea0d7'

/** Package attribution for rendered JS and included extracted-stylesheet inputs. */
export async function noticesForModules(moduleIds) {
  const packages = new Map()
  for (const id of [...new Set(moduleIds)].sort()) {
    if (
      id.startsWith('\0') ||
      !id.replaceAll('\\', '/').includes('/node_modules/')
    )
      continue
    const filename = id.split('?')[0]
    let directory = path.dirname(filename)
    let manifest, manifestBytes
    while (directory !== path.dirname(directory)) {
      try {
        manifestBytes = await readFile(path.join(directory, 'package.json'))
        manifest = JSON.parse(manifestBytes.toString('utf8'))
        if (manifest.name && manifest.version) break
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
      directory = path.dirname(directory)
    }
    if (!manifest?.name || !manifest.version)
      throw new Error(`No package identity for bundled module: ${id}`)
    if (manifest.name.startsWith('@graphspotlight/')) continue
    const key = `${manifest.name}@${manifest.version}`
    const existing = packages.get(key)
    const names = existing
      ? []
      : (await readdir(directory))
          .filter((name) =>
            /^(licen[cs]e|copying|notice)(\b|[._-])/i.test(name)
          )
          .sort()
    const texts = existing?.texts ?? []
    if (
      !existing &&
      !names.some((name) => /^(licen[cs]e|copying)/i.test(name))
    ) {
      const pinned = await pinnedPackageLicense(manifest, manifestBytes)
      if (!pinned) throw new Error(`Missing upstream license text for ${key}`)
      texts.push(pinned)
    }
    for (const name of names) {
      const bytes = await readFile(path.join(directory, name))
      texts.push({
        name,
        bytes,
        sha256: createHash('sha256').update(bytes).digest('hex')
      })
    }
    if (manifest.name === 'elkjs') {
      const digest = createHash('sha256')
        .update(await readFile(filename))
        .digest('hex')
      if (manifest.version !== '0.12.1' || digest !== elkBundleDigest)
        throw new Error(
          'Review the ELK source and notices for this browser input.'
        )
      if (!texts.some((item) => item.name === 'SOURCE.txt')) {
        const bytes = await readFile(elkNoticeFile)
        texts.push({
          name: 'SOURCE.txt',
          bytes,
          sha256: createHash('sha256').update(bytes).digest('hex')
        })
      }
    }
    // Upstream prebundled modules can carry additional embedded-dependency
    // attribution in adjacent files (for example Dagre's graphlib bundle).
    for (const suffix of ['.LEGAL.txt', '.LICENSE.txt']) {
      const file = `${filename}${suffix}`
      const name = path.relative(directory, file).replaceAll('\\', '/')
      if (texts.some((item) => item.name === name)) continue
      try {
        const bytes = await readFile(file)
        texts.push({
          name,
          bytes,
          sha256: createHash('sha256').update(bytes).digest('hex')
        })
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    packages.set(key, {
      name: manifest.name,
      version: manifest.version,
      license: manifest.license ?? null,
      texts
    })
  }
  return [...packages.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, value]) => value)
}

export function bundleNotices({ worker = false } = {}) {
  return {
    name: 'graphora-bundle-notices',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (request.url?.split('?')[0] !== '/' + elkNoticePath) return next()
        try {
          response.setHeader('Content-Type', 'text/plain; charset=utf-8')
          response.end(await readFile(elkNoticeFile))
        } catch (error) {
          next(error)
        }
      })
    },
    renderChunk: {
      order: 'post',
      handler(code, chunk) {
        if (
          !Object.entries(chunk.modules).some(
            ([id, info]) =>
              info.renderedLength > 0 &&
              id.replaceAll('\\', '/').endsWith('/elkjs/lib/elk.bundled.js')
          )
        )
          return null
        const notice = path.posix.relative(
          path.posix.dirname(chunk.fileName),
          elkNoticePath
        )
        return {
          code: `/*! elkjs: Copyright (c) 2017 and 2021 Kiel University and others. Source and licenses: ${notice} */\n${code}`,
          map: null
        }
      }
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const ids = Object.values(bundle)
          .filter((item) => item.type === 'chunk')
          .flatMap((chunk) =>
            Object.entries(chunk.modules)
              .filter(([, info]) => info.renderedLength > 0)
              .map(([id]) => id)
          )
        // Vite extracts CSS then erases its JS (and can remove pure-CSS chunks).
        // Keep included stylesheet inputs when this output actually emits CSS;
        // renderedLength measures JavaScript and cannot prove CSS absence.
        if (
          Object.values(bundle).some(
            (item) =>
              item.type === 'asset' &&
              item.fileName.endsWith('.css') &&
              item.source.length > 0
          )
        ) {
          for (const id of this.getModuleIds()) {
            if (
              /\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/i.test(
                id
              ) &&
              !/[?&](?:inline|raw|url)(?:[=&]|$)/.test(id) &&
              this.getModuleInfo(id)?.isIncluded === true
            )
              ids.push(id)
          }
        }
        const packages = await noticesForModules(ids)
        const elk = packages.find((pkg) => pkg.name === 'elkjs')
        if (elk) {
          this.emitFile({
            type: 'asset',
            fileName: elkNoticePath,
            source: elk.texts.find((text) => text.name === 'SOURCE.txt').bytes
          })
        }
        const index = packages.map(({ name, version, license, texts }) => ({
          name,
          version,
          license,
          files: texts.map(({ name, bytes, sha256, provenance }) => ({
            name,
            bytes: bytes.length,
            sha256,
            ...(provenance ? { provenance } : {})
          }))
        }))
        const prefix = worker
          ? `third-party/worker-${createHash('sha256').update(JSON.stringify(index)).digest('hex').slice(0, 16)}/`
          : ''
        const pieces = [
          Buffer.from(
            'Third-party licenses retain their original terms. Graphora MIT does not relicense these dependencies.\n'
          )
        ]
        for (const item of packages) {
          pieces.push(
            Buffer.from(
              `\n===== ${item.name}@${item.version} (${JSON.stringify(item.license)}) =====\n`
            )
          )
          for (const text of item.texts)
            pieces.push(
              Buffer.from(`\n--- ${text.name}; sha256=${text.sha256} ---\n`),
              text.bytes,
              Buffer.from('\n')
            )
        }
        this.emitFile({
          type: 'asset',
          fileName: `${prefix}THIRD_PARTY_NOTICES.txt`,
          source: Buffer.concat(pieces)
        })
        this.emitFile({
          type: 'asset',
          fileName: `${prefix}third-party-modules.json`,
          source: JSON.stringify(index, null, 2) + '\n'
        })
        this.emitFile({
          type: 'asset',
          fileName: `${prefix}GRAPHORA-LICENSE.txt`,
          source: mitLicense
        })
      }
    }
  }
}
