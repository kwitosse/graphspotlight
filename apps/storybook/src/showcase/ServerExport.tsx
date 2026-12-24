import pdf from './server-export/deliveries.pdf?url'
import png from './server-export/deliveries.png'
import svg from './server-export/deliveries.svg?url'

// The files that export-report.mjs wrote.
const files = [
  { name: 'deliveries.png', url: png, use: 'for chat and email' },
  { name: 'deliveries.svg', url: svg, use: 'for web pages' },
  { name: 'deliveries.pdf', url: pdf, use: 'for print, on A4' }
]

export function ServerExport() {
  return (
    <div className="split">
      <div
        className="surface"
        style={{ display: 'grid', placeItems: 'center', padding: 24 }}
      >
        <img
          src={svg}
          alt="Delivery routes from two ports to four stores"
          style={{
            maxWidth: '100%',
            maxHeight: '100%',
            minHeight: 0,
            borderRadius: 8,
            background: 'white',
            boxShadow: '0 2px 12px rgb(16 25 50 / 18%)'
          }}
        />
      </div>
      <aside>
        <h2>What the job wrote</h2>
        <ul className="plain">
          {files.map(({ name, url, use }) => (
            <li key={name} style={{ marginBlock: '0.75rem' }}>
              <a href={url} download={name}>
                {name}
              </a>
              <br />
              <span className="muted">{use}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
