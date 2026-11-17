import { mergeConfig, type Plugin } from 'vite'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import base from '../../vanilla/vite.config'

const provenance: Plugin = {
  name: 'quality-build-provenance',
  generateBundle() {
    const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8'
    }).trim()
    const sourceDirty =
      execFileSync('git', ['status', '--porcelain'], {
        encoding: 'utf8'
      }).trim().length > 0
    const paths = ['src/fixture.ts', 'src/workload.ts', 'src/resources.ts']
    const sources = Object.fromEntries(
      paths.map((path) => [
        path,
        createHash('sha256')
          .update(readFileSync(new URL(path, import.meta.url)))
          .digest('hex')
      ])
    )
    this.emitFile({
      type: 'asset',
      fileName: 'quality-build.json',
      source: JSON.stringify({ sourceRevision, sourceDirty, sources }, null, 2)
    })
  }
}
export default mergeConfig(base, {
  build: { assetsInlineLimit: 0 },
  plugins: [provenance]
})
