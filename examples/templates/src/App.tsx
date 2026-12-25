import {
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { useCopy, useDarkMode } from '../../playground/src/hooks'
import { templates, type Template } from './templates'

const INSTALL =
  'npm install @graphspotlight/react @graphspotlight/layouts @graphspotlight/renderer'

/** The selected template is part of the address, so links lead to it. */
function useTemplate(): Template {
  const hash = useSyncExternalStore(
    (changed) => {
      window.addEventListener('hashchange', changed)
      return () => window.removeEventListener('hashchange', changed)
    },
    () => window.location.hash.slice(1)
  )
  return templates.find(({ id }) => id === hash) ?? templates[0]!
}

export function App() {
  const template = useTemplate()
  const theme = useDarkMode() ? 'dark' : 'light'
  const { id, title, description, Demo } = template
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    // On phones the templates are a rail. Bring the active one into view.
    const link = nav.current?.querySelector<HTMLElement>('[aria-current]')
    if (nav.current && link)
      nav.current.scrollLeft =
        link.offsetLeft - (nav.current.clientWidth - link.offsetWidth) / 2
  }, [id])
  return (
    <div className="app">
      <header className="intro">
        <h1>Graph templates for React</h1>
        <p>
          Copy a finished view into your project, pass your own data and change
          whatever you like. The code is yours.
        </p>
      </header>
      <nav ref={nav} aria-label="Templates">
        <ul>
          {templates.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                aria-current={item === template ? 'true' : undefined}
              >
                {item.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        <h2>{title}</h2>
        <p className="lead">{description}</p>
        <div className="stage" data-template={id}>
          <Suspense>
            <Demo key={id} theme={theme} />
          </Suspense>
        </div>
        <Code key={`code-${id}`} template={template} />
      </main>
    </div>
  )
}

function Code({
  template: { id, title, data, files, usage }
}: {
  template: Template
}) {
  const [open, setOpen] = useState(files[0]!)
  const add = `npx shadcn@latest add ${new URL(`r/${id}.json`, document.baseURI).href.replace(/#.*/, '')}`
  return (
    <section className="code" aria-label={`Code of ${title}`}>
      <h3>Add it to your app</h3>
      <p>
        With shadcn, one command installs the packages and adds the files to
        your components folder.
      </p>
      <Command text={add} label="Copy the shadcn command" />
      <p>Or install the packages and copy the three files below.</p>
      <Command text={INSTALL} label="Copy the install command" />
      <h3>Use it</h3>
      <p>{data}</p>
      <Snippet source={usage} />
      <h3>Files</h3>
      <fieldset className="tabs">
        <legend className="sr-only">File</legend>
        {files.map((file) => (
          <label key={file.name}>
            <input
              type="radio"
              name="file"
              checked={open === file}
              onChange={() => setOpen(file)}
            />
            {file.name}
          </label>
        ))}
      </fieldset>
      <Snippet key={open.name} source={open} primary />
    </section>
  )
}

function Command({ text, label }: { text: string; label: string }) {
  const [state, copy] = useCopy()
  return (
    <div className="command">
      <code tabIndex={0}>{text}</code>
      <button
        type="button"
        className="button"
        aria-label={label}
        onClick={() => copy(text)}
      >
        {COPY[state]}
      </button>
    </div>
  )
}

function Snippet({
  source,
  primary = false
}: {
  source: Template['usage']
  primary?: boolean
}) {
  const [text, setText] = useState('')
  const [state, copy] = useCopy()
  useEffect(() => {
    let current = true
    void source.read().then((value) => {
      if (current) setText(value)
    })
    return () => {
      current = false
    }
  }, [source])
  return (
    <div className="snippet">
      <pre tabIndex={0}>
        <code>{text}</code>
      </pre>
      <button
        type="button"
        className={`button${primary ? ' primary' : ''}`}
        aria-label={`Copy ${source.name}`}
        disabled={text === ''}
        onClick={() => copy(text)}
      >
        {COPY[state]}
      </button>
    </div>
  )
}

const COPY = { idle: 'Copy', done: 'Copied', failed: 'Select and copy' }
