import data from './sample.json'
import type { RepoMap } from './map'

const { files, imports, date, ...about } = data
const paths = files.map(([path]) => String(path))

/** The packages of this library, saved by `update-sample.mjs`. */
export const sampleMap: RepoMap = {
  ...about,
  files: files.map(([path, lines, language]) => ({
    path: String(path),
    lines: Number(lines),
    language: String(language)
  })),
  imports: imports.map(([from, to, type]) => {
    const source = paths[from!]!
    const target = paths[to!]!
    return { id: `${source}\n${target}`, source, target, typeOnly: type === 1 }
  })
}
export const sampleDate = new Date(date).toLocaleDateString('en-US', {
  dateStyle: 'long',
  timeZone: 'UTC'
})
