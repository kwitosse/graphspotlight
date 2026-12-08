export interface ContractCase {
  title: string
  run: () => unknown
  variants?: { label: string; run: () => unknown }[]
}

type Arguments<Row> = Row extends readonly unknown[] ? [...Row] : [Row]
interface ContractContext {
  onTestFinished: (hook: ContractBody) => void
}

type ContractBody = (context: ContractContext) => unknown

interface RegisterCase {
  (title: string, run: ContractBody): void
  each<Row>(
    rows: readonly Row[]
  ): (title: string, run: (...row: Arguments<Row>) => unknown) => void
}

/** Register pure, explicitly reviewed Vitest cases inside a fresh fixture scope. */
export function collectCases(
  register: (api: {
    describe: (title: string, register: () => void) => void
    it: RegisterCase
    test: RegisterCase
  }) => void,
  restore?: () => void
): ContractCase[] {
  const cases: ContractCase[] = []
  const afterRun = (run: ContractBody) => async () => {
    const finished: ContractBody[] = restore ? [restore] : []
    const errors: unknown[] = []
    const context: ContractContext = {
      onTestFinished(hook) {
        finished.push(hook)
      }
    }
    try {
      await run(context)
    } catch (error) {
      errors.push(error)
    }
    for (const hook of finished.reverse()) {
      try {
        await hook(context)
      } catch (error) {
        errors.push(error)
      }
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1)
      throw new AggregateError(errors, 'Multiple contract or cleanup errors')
  }
  const it = (title: string, run: ContractBody) => {
    cases.push({ title, run: afterRun(run) })
  }
  it.each =
    <Row>(rows: readonly Row[]) =>
    (title: string, run: (...row: Arguments<Row>) => unknown) => {
      const tuples = rows.every(Array.isArray)
      const variants = rows.map((row, index) => {
        const label =
          typeof row === 'string' ||
          typeof row === 'number' ||
          typeof row === 'boolean'
            ? JSON.stringify(row)
            : Array.isArray(row) && typeof row[0] === 'string'
              ? row[0]
              : 'Fixture ' + (index + 1)
        const args = (tuples ? row : [row]) as Arguments<Row>
        return { label, run: afterRun(() => run(...args)) }
      })
      cases.push({
        title,
        variants,
        async run() {
          for (const variant of variants) await variant.run()
        }
      })
    }
  register({ describe: (_title, run) => run(), it, test: it })
  return cases
}
