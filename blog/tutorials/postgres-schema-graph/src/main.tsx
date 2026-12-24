import { createRoot } from 'react-dom/client'
import { SchemaMap } from './SchemaMap'
import './style.css'

const dark = matchMedia('(prefers-color-scheme: dark)').matches

createRoot(document.querySelector('#root')!).render(<SchemaMap dark={dark} />)
