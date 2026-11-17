import { mergeConfig, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import base from '../../vanilla/vite.config'
import { runtimeProof } from '../../../scripts/incremental-diagnostic-provenance.mjs'

const provenance: Plugin = {
  name: 'incremental-diagnostic-provenance',
  generateBundle() {
    const proof = runtimeProof(
      fileURLToPath(new URL('../../../', import.meta.url))
    )
    if (proof.sourceDirty)
      throw new Error('Diagnostic build requires committed clean sources')
    this.emitFile({
      type: 'asset',
      fileName: 'diagnostic-build.json',
      source: JSON.stringify(proof, null, 2)
    })
  }
}
export default mergeConfig(base, {
  build: { assetsInlineLimit: 0, sourcemap: true },
  plugins: [provenance]
})
