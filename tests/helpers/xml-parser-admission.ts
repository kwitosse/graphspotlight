import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import process from 'node:process'

/** Shared published-artifact admission for both optional XML adapters. */
export function checkXmlParserAdmission() {
  const output = execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL(
          '../../packages/adapter-graphml/scripts/parser-admission.mjs',
          import.meta.url
        )
      )
    ],
    {
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' }
    }
  )
  return JSON.parse(output)
}
