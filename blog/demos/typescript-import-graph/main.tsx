import { createRoot } from 'react-dom/client'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import { App } from '../../tutorials/typescript-import-graph/src/App'
import data from '../../tutorials/typescript-import-graph/src/graph.json'
import '../../tutorials/typescript-import-graph/src/style.css'
import './style.css'

const page = document.documentElement
const root = createRoot(document.querySelector('#root')!)
const render = () =>
  root.render(<App data={data} dark={colorMode(page) === 'dark'} />)
watchColorMode(page, render)
render()
