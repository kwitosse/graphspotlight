import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import { App } from '../../tutorials/dbt-lineage-graph/src/App'
import manifest from '../../tutorials/dbt-lineage-graph/src/data/manifest.json'
import runResults from '../../tutorials/dbt-lineage-graph/src/data/run_results.json'
import { buildLineage } from '../../tutorials/dbt-lineage-graph/src/lineage'
import '../../tutorials/dbt-lineage-graph/src/style.css'
import './style.css'

const lineage = buildLineage(manifest, runResults)
const page = document.documentElement
const root = createRoot(document.querySelector('#root')!)

function render(): void {
  root.render(
    <StrictMode>
      <App
        lineage={lineage}
        dark={colorMode(page) === 'dark'}
        start="model.jaffle_shop.orders"
      />
    </StrictMode>
  )
}

watchColorMode(page, render)
render()
