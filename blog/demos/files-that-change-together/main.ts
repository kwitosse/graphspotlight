import { setMode } from '../../tutorials/files-that-change-together/src/co-change'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import '../../../examples/shared/product.css'
import './style.css'

const root = document.documentElement
setMode(colorMode(root))
watchColorMode(root, setMode)

// The demo sits in a longer page, so a plain mouse wheel scrolls that page.
window.addEventListener(
  'wheel',
  (event) => {
    if (!event.ctrlKey && !event.metaKey) event.stopPropagation()
  },
  { capture: true, passive: true }
)
