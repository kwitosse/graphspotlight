import { mergeConfig } from 'vite'
import base from '../react/vite.config'
export default mergeConfig(base, { build: { assetsInlineLimit: 0 } })
