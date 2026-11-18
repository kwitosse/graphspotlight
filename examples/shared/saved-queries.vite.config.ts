import { mergeConfig } from 'vite'
import base from '../react/vite.config'

// Follow the existing example build contract: consume compiled SDK entries,
// including the browser force-worker.js asset and its worker bundle notices.
export default mergeConfig(base, { build: { assetsInlineLimit: 0 } })
