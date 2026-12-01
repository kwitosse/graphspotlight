import { useId, useState } from 'react'
import { Chrome, Source } from './Chrome'
import type { ContractCase } from './contract-runner'

interface Props {
  title: string
  suite: string
  source: string
  apis: string[]
  load: () => ContractCase[]
  index: number
}

export function ContractStory({
  title,
  suite,
  source,
  apis,
  load,
  index
}: Props) {
  const id = useId()
  const [result, setResult] = useState<{
    status: 'pass' | 'error'
    message: string
  }>()
  const [running, setRunning] = useState(false)

  const run = async () => {
    setRunning(true)
    setResult(undefined)
    try {
      const test = load()[index]
      if (!test || test.title !== title)
        throw new Error('Contract case does not match the story.')
      await test.run()
      setResult({
        status: 'pass',
        message: 'All assertions passed for this fixture.'
      })
    } catch (error) {
      setResult({
        status: 'error',
        message: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setRunning(false)
    }
  }

  return (
    <Chrome>
      <p className="muted">{suite}</p>
      <h1>{title}</h1>
      <p>
        Run the synthetic fixture to compare the SDK result with the assertions
        in the example.
      </p>
      <div className="catalog-controls">
        <button
          aria-controls={id}
          type="button"
          data-primary
          disabled={running}
          onClick={() => void run()}
        >
          {running ? 'Running…' : 'Run contract'}
        </button>
        <button
          type="button"
          disabled={running || !result}
          onClick={() => setResult(undefined)}
        >
          Reset result
        </button>
        <a href="../docs/api/reference/index.html" target="_top">
          API reference
        </a>
      </div>
      <p
        id={id}
        className="result"
        role={result?.status === 'error' ? 'alert' : 'status'}
        data-result={result?.status ?? 'idle'}
      >
        {result?.message ?? 'Ready to run.'}
      </p>
      <ul aria-label="Public entry points">
        {apis.map((api) => (
          <li key={api}>
            <code>{api}</code>
          </li>
        ))}
      </ul>
      <Source source={source} label="Copyable Vitest fixture" />
    </Chrome>
  )
}
