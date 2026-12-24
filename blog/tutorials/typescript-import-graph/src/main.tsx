import { createRoot } from 'react-dom/client'
import { App } from './App'
import type { ImportGraph } from './graph'
import data from './graph.json'
import './style.css'

const root = createRoot(document.querySelector('#root')!)
const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
const render = () =>
  root.render(<App data={data satisfies ImportGraph} dark={darkMode.matches} />)
darkMode.addEventListener('change', render)
render()
