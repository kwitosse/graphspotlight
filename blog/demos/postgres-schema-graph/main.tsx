import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import { SchemaMap } from '../../tutorials/postgres-schema-graph/src/SchemaMap'
import '../../../examples/shared/product.css'
import '../../tutorials/postgres-schema-graph/src/style.css'
import './style.css'

const root = document.documentElement

function Demo() {
  const mode = useSyncExternalStore(
    (changed) => watchColorMode(root, changed),
    () => colorMode(root)
  )
  return <SchemaMap dark={mode === 'dark'} start="sales.salesorderheader" />
}

createRoot(document.querySelector('#root')!).render(<Demo />)
