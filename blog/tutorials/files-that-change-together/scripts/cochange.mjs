import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import process from 'node:process'

const repo = process.argv[2] ?? '.'
const maxFiles = 30 // Ignore formatting runs and mass renames.
const minShared = 10 // Ignore pairs that met only a few times.
const minScore = 0.2

const git = (command) =>
  execFileSync('git', ['-C', repo, ...command.split(' ')], {
    encoding: 'utf8',
    maxBuffer: Infinity
  }).split('\0')

// 1. Read the log, newest commit first. With -z, a NUL byte ends every field.
const fields = git(
  'log --no-merges --find-renames --name-status -z --format=%h%x09%s'
).map((field) => field.replace(/^\n/, ''))
const commits = []
for (let i = 0; i < fields.length; i++) {
  if (fields[i] === '') continue
  if (/^R\d+$/.test(fields[i])) {
    const from = fields[++i]
    commits.at(-1).files.push({ path: fields[++i], from })
  } else if (/^[A-Z]$/.test(fields[i])) {
    commits.at(-1).files.push({ path: fields[++i] })
  } else {
    const [hash, ...subject] = fields[i].split('\t')
    commits.push({ hash, subject: subject.join('\t'), files: [] })
  }
}

// 2. Count the commits of each file and of each pair of files.
const existing = new Set(git('ls-tree -r -z --name-only --full-tree HEAD'))
const nameToday = new Map()
const changes = new Map()
const pairs = new Map()
for (const commit of commits) {
  const files = commit.files.map(({ path, from }) => ({
    path: nameToday.get(path) ?? path,
    from
  }))
  // Everything further down the log is older and uses the old name.
  for (const { path, from } of files) if (from) nameToday.set(from, path)
  if (files.length > maxFiles) continue

  const paths = [...new Set(files.map(({ path }) => path))]
    .filter((path) => existing.has(path))
    .sort()
  for (const [i, source] of paths.entries()) {
    changes.set(source, (changes.get(source) ?? 0) + 1)
    for (const target of paths.slice(i + 1)) {
      const id = `${source} + ${target}`
      if (!pairs.has(id)) pairs.set(id, { id, source, target, commits: [] })
      pairs.get(id).commits.push(commit)
    }
  }
}

// 3. Score the pairs and keep the strong ones.
const kept = [...pairs.values()]
  .map((pair) => {
    const shared = pair.commits.length
    const either = changes.get(pair.source) + changes.get(pair.target) - shared
    return { ...pair, score: Number((shared / either).toFixed(3)) }
  })
  .filter((pair) => pair.commits.length >= minShared && pair.score >= minScore)
  .sort((a, b) => b.score - a.score)
const graph = {
  pairs: kept.map((pair) => ({
    ...pair,
    commits: pair.commits.map(({ hash }) => hash)
  })),
  subjects: Object.fromEntries(
    kept.flatMap((pair) => pair.commits.map((c) => [c.hash, c.subject]))
  )
}
writeFileSync('src/graph.json', JSON.stringify(graph))
process.stdout.write(`${commits.length} commits, ${kept.length} pairs kept\n`)
