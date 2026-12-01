export interface ContractCase {
  title: string
  run: () => unknown
}

/** Register pure, explicitly reviewed Vitest cases inside a fresh fixture scope. */
export function collectCases(
  register: (api: {
    describe: (title: string, register: () => void) => void
    it: (title: string, run: ContractCase['run']) => void
    test: (title: string, run: ContractCase['run']) => void
  }) => void
): ContractCase[] {
  const cases: ContractCase[] = []
  const it = (title: string, run: ContractCase['run']) => {
    cases.push({ title, run })
  }
  register({ describe: (_title, run) => run(), it, test: it })
  return cases
}
