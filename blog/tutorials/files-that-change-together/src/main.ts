import { setMode } from './co-change'

const dark = matchMedia('(prefers-color-scheme: dark)')
const update = () => setMode(dark.matches ? 'dark' : 'light')
dark.addEventListener('change', update)
update()
