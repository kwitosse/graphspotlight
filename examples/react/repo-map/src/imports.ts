import type { Import } from './map'
import { above, folderOf, isInside, join, nameOf } from './paths'

type Texts = ReadonlyMap<string, string>
interface Found {
  target: string
  typeOnly?: boolean
  /** The names that are used. Missing when it may be everything. */
  names?: string[]
  /** Names that others can import from here, with their name in `target`. */
  passesOn?: Map<string, string> | 'all'
}
type Reader = (path: string, text: string) => Found[]

/**
 * Finds which file imports which. It reads the text instead of running a
 * compiler, so an import that is put together while the code runs is missed.
 */
export function findImports(
  files: Texts,
  settings: Texts,
  { throughIndex = false }: ImportOptions = {}
): Import[] {
  const readers = createReaders(files, settings)
  const all = new Map<string, Found[]>()
  for (const [source, text] of files) {
    const reader = readers.get(extensionOf(source))
    const items = typeof reader === 'function' ? reader(source, text) : []
    all.set(
      source,
      items.filter(({ target }) => target !== source && files.has(target))
    )
  }
  const origins = throughIndex ? createOrigins(files, all) : null
  const imports: Import[] = []
  for (const [source, items] of all) {
    const found = new Map<string, { typeOnly: boolean; via: Set<string> }>()
    const add = (target: string, typeOnly: boolean, via?: string) => {
      const entry = found.get(target) ?? { typeOnly: true, via: new Set() }
      // One import that is needed when the code runs is enough.
      entry.typeOnly &&= typeOnly
      if (via) entry.via.add(via)
      found.set(target, entry)
    }
    for (const { target, typeOnly = false, names, passesOn } of items) {
      const homes = passesOn ? null : origins?.(target, names)
      if (!homes) add(target, typeOnly)
      else
        for (const home of homes)
          if (home !== source)
            add(home, typeOnly, home === target ? undefined : target)
    }
    for (const [target, { typeOnly, via }] of found)
      imports.push({
        id: `${source}\n${target}`,
        source,
        target,
        typeOnly,
        ...(via.size > 0 && { via: [...via] })
      })
  }
  return imports
}
export interface ImportOptions {
  /**
   * Many folders have an index file that only passes on what other files
   * export. This links to those files, so that a change in one of them does
   * not seem to reach everybody who imports the index.
   */
  throughIndex?: boolean
}

/** Finds the files that names really come from. Null when that is unclear. */
function createOrigins(files: Texts, all: ReadonlyMap<string, Found[]>) {
  const passers = new Map<string, Found[]>()
  for (const [path, items] of all) {
    const passing = items.filter(({ passesOn }) => passesOn)
    if (passing.length > 0) passers.set(path, passing)
  }
  const own = new Map<string, ReadonlySet<string>>()
  const defines = (path: string, name: string) => {
    if (!own.has(path)) own.set(path, exportsOf(path, files.get(path)!))
    return own.get(path)!.has(name)
  }
  const origin = (
    path: string,
    name: string,
    seen: ReadonlySet<string>
  ): string | null => {
    if (seen.has(path)) return null
    const passing = passers.get(path)
    // What a file writes itself wins over what it passes on.
    if (defines(path, name)) return path
    if (!passing) return null
    const next = new Set([...seen, path])
    for (const { target, passesOn } of passing) {
      if (passesOn === 'all') continue
      const inner = passesOn!.get(name)
      if (inner === undefined) continue
      return inner === '*' ? target : (origin(target, inner, next) ?? target)
    }
    if (name !== 'default')
      for (const { target, passesOn } of passing)
        if (passesOn === 'all') {
          const home = origin(target, name, next)
          if (home) return home
        }
    return null
  }
  return (path: string, names: string[] | undefined): Set<string> | null => {
    if (!names || names.length === 0 || !passers.has(path)) return null
    // Without a clear answer the index itself stays the target.
    return new Set(names.map((name) => origin(path, name, new Set()) ?? path))
  }
}

/** Names that a file defines for others. */
function exportsOf(path: string, text: string): Set<string> {
  const names = new Set<string>()
  if (path.endsWith('.py')) {
    for (const [, name] of text.matchAll(
      /^(?:async[ \t]+def|def|class)[ \t]+(\w+)/gm
    ))
      names.add(name!)
    for (const [, name] of text.matchAll(/^(\w+)[ \t]*(?::[^=\n]+)?=(?!=)/gm))
      names.add(name!)
    return names
  }
  const code = withoutComments(text)
  for (const [, name] of code.matchAll(
    /\bexport\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:const\s+enum|function\s*\*?|class|const|let|var|type|interface|enum|namespace)\s+([\w$]+)/g
  ))
    names.add(name!)
  if (/\bexport\s+default\b/.test(code) || /\.(vue|svelte|astro)$/.test(path))
    names.add('default')
  for (const [, list = ''] of code.matchAll(
    /\bexport\s+(?:type\s+)?\{([^{}]*)\}(?!\s*from\b)/g
  ))
    for (const [, outer] of readNames(list)) names.add(outer)
  return names
}

/** `a, type b as c` becomes `[a, a]` and `[b, c]`. */
function readNames(list: string): [string, string][] {
  return list.split(',').flatMap((item): [string, string][] => {
    const match =
      /^\s*(?:type\s+(?!as\b))?([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(item)
    return match ? [[match[1]!, match[2] ?? match[1]!]] : []
  })
}

/** What stands between `import` or `export` and `from`. */
function readClause(statement: string): Pick<Found, 'names' | 'passesOn'> {
  const isExport = statement.startsWith('export')
  const clause = statement
    .replace(/^(?:import|export)\s+(?:type\s+(?!from\b|,))?/, '')
    .replace(/\bfrom\s*["'][^"']*["']$/, '')
    .trim()
  const list = /\{([^{}]*)\}/.exec(clause)?.[1]
  const pairs = list === undefined ? [] : readNames(list)
  if (isExport) {
    if (clause === '*') return { passesOn: 'all' }
    const whole = /^\*\s*as\s+([\w$]+)$/.exec(clause)?.[1]
    if (whole) return { passesOn: new Map([[whole, '*']]) }
    return { passesOn: new Map(pairs.map(([inner, outer]) => [outer, inner])) }
  }
  if (clause.includes('*')) return {}
  const names = pairs.map(([inner]) => inner)
  if (/^[\w$]/.test(clause)) names.push('default')
  return { names }
}

const extensionOf = (path: string) =>
  path.slice(path.lastIndexOf('.') + 1).toLowerCase()

function createReaders(files: Texts, settings: Texts) {
  const script = scriptReader(files, settings)
  const byClass = classReader(files)
  const c = includeReader(files)
  // A map, because a file may be called `notes.constructor`.
  const readers = new Map<string, Reader>([
    ['py', pythonReader(files)],
    ['go', goReader(files, settings)],
    ['rs', rustReader(files, settings)],
    ['java', byClass],
    ['kt', byClass],
    ['php', byClass],
    ['rb', rubyReader(files)]
  ])
  for (const extension of 'ts tsx mts cts js jsx mjs cjs vue svelte astro'.split(
    ' '
  ))
    readers.set(extension, script)
  for (const extension of 'c h cc cpp cxx hh hpp'.split(' '))
    readers.set(extension, c)
  return readers
}

/** Removes comments and leaves strings alone, so `//` in an address survives. */
function withoutComments(text: string): string {
  return text.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
    (part) => (part.startsWith('/') ? ' ' : part)
  )
}

/* JavaScript and TypeScript */

const FROM =
  /\b(?:import|export)\s+(type\s+(?!from\b|,))?(?:[\w$*\s,]|\{[^{}]*\})*?\bfrom\s*(["'])([^"'\n]+)\2/g
const DIRECT =
  /\bimport\s*(["'])([^"'\n]+)\1|\b(?:import|require)\s*\(\s*(["'])([^"'\n]+)\3/g
const ENDINGS = [
  '',
  ...'ts tsx mts cts js jsx mjs cjs vue svelte astro'
    .split(' ')
    .map((extension) => `.${extension}`)
]

function scriptReader(files: Texts, settings: Texts): Reader {
  const packages = new Map<string, { folder: string; entries: string[] }>()
  const internal = new Map<string, [string, string][]>()
  const aliases = new Map<string, [string, string[]][]>()
  for (const [path, text] of settings) {
    const folder = folderOf(path)
    const data = readJson(text)
    if (!data) continue
    if (nameOf(path) === 'package.json') {
      if (typeof data.name === 'string')
        packages.set(data.name, {
          folder,
          entries: [data.source, data.module, data.main, data.types].filter(
            (entry) => typeof entry === 'string'
          )
        })
      const own = Object.entries(object(data.imports)).flatMap(
        ([name, value]): [string, string][] => {
          const target = firstString(value)
          return target ? [[name, target]] : []
        }
      )
      if (own.length > 0) internal.set(folder, own)
    } else if (/^[jt]sconfig/.test(nameOf(path))) {
      const options = object(data.compilerOptions)
      const base = join(
        folder,
        typeof options.baseUrl === 'string' ? options.baseUrl : ''
      )
      if (base === null) continue
      const rules = Object.entries(object(options.paths)).flatMap(
        ([pattern, targets]): [string, string[]][] =>
          Array.isArray(targets)
            ? [
                [
                  pattern,
                  targets.flatMap((target) => {
                    const full =
                      typeof target === 'string' ? join(base, target) : null
                    return full === null ? [] : [full]
                  })
                ]
              ]
            : []
      )
      if (typeof options.baseUrl === 'string') rules.push(['*', [`${base}/*`]])
      if (rules.length > 0)
        aliases.set(folder, [...(aliases.get(folder) ?? []), ...rules])
    }
  }

  /** The file for a path without an ending, or for a folder. */
  function find(path: string | null): string | null {
    if (path === null) return null
    // TypeScript writes `./a.js` and means `./a.ts`.
    const stem = path.replace(/\.([cm]?)jsx?$/, '')
    for (const base of new Set([path, stem]))
      for (const ending of ENDINGS)
        if (files.has(base + ending)) return base + ending
    for (const ending of ENDINGS.slice(1)) {
      const index = join(path, `index${ending}`)
      if (index !== null && files.has(index)) return index
    }
    return null
  }

  function match(
    name: string,
    rules: readonly [string, readonly string[]][]
  ): string | null {
    for (const [pattern, targets] of rules) {
      const [start = '', end] = pattern.split('*')
      const fits =
        end === undefined
          ? name === pattern
          : name.startsWith(start) &&
            name.endsWith(end) &&
            name.length >= start.length + end.length
      if (!fits) continue
      const middle = name.slice(start.length, name.length - (end?.length ?? 0))
      for (const target of targets) {
        const file = find(join(target.replaceAll('*', () => middle)))
        if (file) return file
      }
    }
    return null
  }

  function resolve(source: string, wanted: string): string | null {
    const name = wanted.replace(/[?#].*$/, '') || wanted
    const folder = folderOf(source)
    if (/^\.\.?(\/|$)/.test(name)) return find(join(folder, name))
    const folders = above(folder)
    for (const at of folders) {
      const file = match(name, aliases.get(at) ?? [])
      if (file) return file
    }
    if (wanted.startsWith('#'))
      for (const at of folders) {
        const rules = internal.get(at)
        if (rules)
          return match(
            wanted,
            rules.map(([key, target]) => [key, [join(at, target) ?? '']])
          )
      }
    const parts = name.split('/')
    const packageName = parts.slice(0, name.startsWith('@') ? 2 : 1).join('/')
    const known = packages.get(packageName)
    if (known) {
      const rest = name.slice(packageName.length + 1)
      const places = rest
        ? [`src/${rest}`, rest, `src/${rest}/index`]
        : [...known.entries.flatMap(sourceOf), 'src/index', 'index', 'src/main']
      for (const place of places) {
        const file = find(join(known.folder, place))
        if (file) return file
      }
      return null
    }
    // Many projects set these up in their bundler, which is not read here.
    const short = /^[@~]\/(.+)$/.exec(name)
    if (short)
      for (const at of folders) {
        const file =
          find(join(at, 'src', short[1]!)) ?? find(join(at, short[1]!))
        if (file) return file
      }
    return null
  }

  return (source, text) => {
    const code = withoutComments(text)
    const found: Found[] = []
    const add = (
      name: string | undefined,
      typeOnly: boolean,
      clause: Pick<Found, 'names' | 'passesOn'> = {}
    ) => {
      const target = name && resolve(source, name)
      if (target) found.push({ target, typeOnly, ...clause })
    }
    for (const [statement, type, , name] of code.matchAll(FROM))
      add(name, type !== undefined, readClause(statement))
    for (const [, , plain, , called] of code.matchAll(DIRECT))
      add(plain ?? called, false)
    return found
  }
}

/** Packages point to built files. The map wants the source they come from. */
function sourceOf(entry: string): string[] {
  const source = entry.replace(
    /(^|\/)(dist|lib|build|out|es|esm|cjs)\//,
    '$1src/'
  )
  return [entry, source.replace(/\.d\.([cm]?)ts$/, '.$1ts')]
}
function firstString(value: unknown): string | null {
  if (typeof value === 'string') return value
  for (const item of Object.values(object(value))) {
    const text = firstString(item)
    if (text) return text
  }
  return null
}
function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {}
}
/** tsconfig.json may hold comments and commas that JSON does not allow. */
function readJson(text: string): Record<string, unknown> | null {
  for (const attempt of [
    () => text,
    () =>
      text
        .replace(/"(?:\\.|[^"\\\n])*"|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (part) =>
          part.startsWith('"') ? part : ''
        )
        .replace(/,(\s*[}\]])/g, '$1')
  ])
    try {
      return object(JSON.parse(attempt()))
    } catch {
      // Try the next way to read it.
    }
  return null
}

/* Python */

function pythonReader(files: Texts): Reader {
  const module = (path: string | null) =>
    path === null
      ? null
      : ([`${path}.py`, `${path}/__init__.py`].find((file) =>
          files.has(file)
        ) ?? null)
  return (source, text) => {
    const code = text.replace(/("""|''')[\s\S]*?\1|#[^\n]*/g, '')
    const folders = above(folderOf(source))
    // A program can start in any folder above, or in `src` next to it.
    const roots = folders.flatMap((folder) => [
      folder,
      folder ? `${folder}/src` : 'src'
    ])
    const find = (dots: number, name: string): string | null => {
      const path = name.replaceAll('.', '/')
      if (dots > 0) {
        const start = folders[dots - 1]
        return start === undefined
          ? null
          : module([start, path].filter(Boolean).join('/'))
      }
      for (const root of roots) {
        const file = module(join(root, path))
        if (file) return file
      }
      return null
    }
    // `if TYPE_CHECKING:` and the indented lines below it.
    const blocks = [
      ...code.matchAll(
        /^([ \t]*)if[ \t]+(?:\w+\.)?TYPE_CHECKING[ \t]*:[^\n]*(?:\n(?:\1[ \t]+[^\n]*|[ \t]*(?=\n)|\1\)))*/gm
      )
    ].map(({ index, 0: block }) => [index, index + block.length] as const)
    const isTyping = (index: number) =>
      blocks.some(([start, end]) => index >= start && index < end)
    const isPackage = nameOf(source) === '__init__.py'
    const found: Found[] = []
    for (const match of code.matchAll(
      /^[ \t]*from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(?:\(([^)]*)\)|([^\n;]+))/gm
    )) {
      const [, dots = '', name = '', group, line] = match
      const typeOnly = isTyping(match.index)
      const home = find(dots.length, name)
      for (const item of (group ?? line ?? '').split(',')) {
        const [, part, alias = part] =
          /^\s*(\w+)(?:\s+as\s+(\w+))?/.exec(item) ?? []
        // `from package import module` points to the module.
        const inner =
          part && find(dots.length, [name, part].filter(Boolean).join('.'))
        const target = inner || home
        if (!target) continue
        const isAll = item.trim() === '*'
        found.push({
          target,
          typeOnly,
          ...(part && !inner && { names: [part] }),
          // A package can import a name only to offer it to others.
          ...(isPackage &&
            (isAll
              ? { passesOn: 'all' as const }
              : alias && {
                  passesOn: new Map([[alias, inner ? '*' : part!]])
                }))
        })
      }
    }
    for (const { index, 1: names = '' } of code.matchAll(
      /^[ \t]*import[ \t]+([\w., \t]+)/gm
    ))
      for (const item of names.split(',')) {
        const name = /^\s*([\w.]+)/.exec(item)?.[1]
        const target = name && find(0, name)
        if (target) found.push({ target, typeOnly: isTyping(index) })
      }
    return found
  }
}

/* Go */

/** Go imports a folder. The names that are used tell which files are meant. */
function goReader(files: Texts, settings: Texts): Reader {
  const modules = [...settings].flatMap(([path, text]) => {
    const name = /^module\s+"?([^\s"]+)/m.exec(text)?.[1]
    return nameOf(path) === 'go.mod' && name
      ? [{ name, folder: folderOf(path) }]
      : []
  })
  const byFolder = new Map<string, Map<string, string>>()
  const packageNames = new Map<string, string>()
  for (const [path, text] of files) {
    if (!path.endsWith('.go')) continue
    const folder = folderOf(path)
    const names = byFolder.get(folder) ?? new Map<string, string>()
    byFolder.set(folder, names)
    const code = withoutComments(text)
    const own = /^package\s+(\w+)/m.exec(code)?.[1]
    if (own) packageNames.set(folder, own)
    for (const [, name] of code.matchAll(
      /^(?:func|type|var|const)\s+([A-Z]\w*)/gm
    ))
      names.set(name!, path)
    for (const [, block = ''] of code.matchAll(
      /^(?:type|var|const)\s*\(\n([\s\S]*?)^\)/gm
    ))
      for (const [, name] of block.matchAll(/^\t([A-Z]\w*)/gm))
        names.set(name!, path)
  }
  return (_, text) => {
    const code = withoutComments(text)
    const found: Found[] = []
    const head = [
      ...code.matchAll(/^import\s*\(([\s\S]*?)^\)|^import\s+([^\n(]+)/gm)
    ]
      .map(([, block, line]) => block ?? line)
      .join('\n')
    for (const [, alias, name = ''] of head.matchAll(
      /(?:([\w.]+)[ \t]+)?"([^"\n]+)"/g
    )) {
      const home = modules.find(
        (item) => isInside(name, item.name) || name === item.name
      )
      if (!home) continue
      const folder = join(home.folder, name.slice(home.name.length))!
      const names = byFolder.get(folder)
      if (!names) continue
      const used = alias ?? packageNames.get(folder) ?? nameOf(folder)
      if (!/^\w+$/.test(used)) continue
      for (const [, part] of code.matchAll(
        new RegExp(`\\b${used}\\.([A-Z]\\w*)`, 'g')
      )) {
        const target = names.get(part!)
        if (target) found.push({ target })
      }
    }
    return found
  }
}

/* Rust */

function rustReader(files: Texts, settings: Texts): Reader {
  const crates = new Map<string, string>()
  for (const [path, text] of settings) {
    const name =
      nameOf(path) === 'Cargo.toml' &&
      /^\[package\][^[]*?^name\s*=\s*"([^"]+)"/m.exec(text)?.[1]
    if (name) crates.set(name.replaceAll('-', '_'), folderOf(path))
  }
  /** Where the modules inside a file are kept. */
  const inside = (path: string) =>
    /(^|\/)(mod|lib|main)\.rs$/.test(path)
      ? folderOf(path)
      : path.replace(/\.rs$/, '')
  const module = (path: string | null) =>
    path === null
      ? null
      : ([`${path}.rs`, `${path}/mod.rs`].find((file) => files.has(file)) ??
        null)
  const rootOf = (folder: string) =>
    ['src/lib.rs', 'src/main.rs']
      .map((file) => join(folder, file)!)
      .find((file) => files.has(file)) ?? null

  return (source, text) => {
    const code = withoutComments(text)
    const found: Found[] = []
    for (const [, name] of code.matchAll(
      /^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/gm
    )) {
      const target = module(join(inside(source), name!))
      if (target) found.push({ target })
    }
    const home = above(folderOf(source)).find((folder) =>
      settings.has(join(folder, 'Cargo.toml')!)
    )
    for (const [, tree = ''] of code.matchAll(/\buse\s+([^;]+);/g))
      for (const steps of expand(tree.replace(/\s+/g, ' '))) {
        let [first, ...rest] = steps
        let folder: string | null
        let last: string | null
        const root = first === 'crate' ? home : crates.get(first ?? '')
        if (root !== undefined) {
          folder = join(root, 'src')
          last = rootOf(root)
        } else if (first === 'self' || first === 'super') {
          folder = inside(source)
          last = null
          while (first === 'super' && folder !== null) {
            folder = join(folder, '..')
            ;[first, ...rest] = rest[0] === 'super' ? rest : ['', ...rest]
          }
        } else continue
        // The path ends with a name. The last step that is a file counts.
        for (const step of rest) {
          folder = folder === null ? null : join(folder, step)
          const next = module(folder)
          if (!next) break
          last = next
        }
        if (last) found.push({ target: last })
      }
    return found
  }
}

/** `a::{b, c::d}` becomes `a::b` and `a::c::d`. */
function expand(tree: string): string[][] {
  const open = tree.indexOf('{')
  if (open < 0)
    return [
      tree
        .replace(/ as .*$/, '')
        .split('::')
        .map((step) => step.trim())
        .filter(Boolean)
    ]
  const start = tree
    .slice(0, open)
    .split('::')
    .map((step) => step.trim())
    .filter(Boolean)
  const parts: string[] = []
  let depth = 0
  let from = open + 1
  for (let at = open; at < tree.length; at++) {
    if (tree[at] === '{') depth++
    else if (tree[at] === '}') depth--
    if (
      (tree[at] === ',' && depth === 1) ||
      (tree[at] === '}' && depth === 0)
    ) {
      parts.push(tree.slice(from, at))
      from = at + 1
    }
    if (depth === 0) break
  }
  return parts
    .filter((part) => part.trim() !== '')
    .flatMap((part) => expand(part).map((steps) => [...start, ...steps]))
}

/* Java, Kotlin and PHP: a file is found by its package and class name. */

function classReader(files: Texts): Reader {
  const classes = new Map<string, string>()
  const siblings = new Map<string, Map<string, string>>()
  for (const [path, text] of files) {
    if (!/\.(java|kt|php)$/.test(path)) continue
    const space = /^\s*(?:package|namespace)\s+([\w.\\]+)/m
      .exec(withoutComments(text))?.[1]
      ?.replaceAll('\\', '.')
    const name = nameOf(path).replace(/\.\w+$/, '')
    classes.set(space ? `${space}.${name}` : name, path)
    const group = siblings.get(space ?? '') ?? new Map<string, string>()
    siblings.set(space ?? '', group.set(name, path))
  }
  return (source, text) => {
    const code = withoutComments(text)
    const isPhp = source.endsWith('.php')
    const found: Found[] = []
    const pattern = isPhp
      ? /^\s*use\s+(?:function\s+|const\s+)?\\?([\w\\]+)/gm
      : /^\s*import\s+(?:static\s+)?([\w.]+)/gm
    for (const [, name = ''] of code.matchAll(pattern)) {
      // A nested class or a static method ends with more names.
      let at = name.replaceAll('\\', '.')
      while (at && !classes.has(at))
        at = at.slice(0, Math.max(0, at.lastIndexOf('.')))
      const target = classes.get(at)
      if (target) found.push({ target })
    }
    // Classes of the same package are used without an import.
    const space = /^\s*(?:package|namespace)\s+([\w.\\]+)/m
      .exec(code)?.[1]
      ?.replaceAll('\\', '.')
    const near = siblings.get(space ?? '')
    if (near && near.size > 1)
      for (const [word] of code
        .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
        .matchAll(/\b[A-Z]\w*/g)) {
        const target = near.get(word)
        if (target) found.push({ target })
      }
    return found
  }
}

/* Ruby */

function rubyReader(files: Texts): Reader {
  return (source, text) => {
    const found: Found[] = []
    for (const [, kind, name = ''] of text.matchAll(
      /^\s*(require_relative|require|autoload\s+:\w+,)\s*\(?\s*["']([^"'\n]+)["']/gm
    )) {
      const file = name.endsWith('.rb') ? name : `${name}.rb`
      const places =
        kind === 'require_relative'
          ? [join(folderOf(source), file)]
          : above(folderOf(source)).flatMap((folder) => [
              join(folder, file),
              join(folder, 'lib', file)
            ])
      const target = places.find((path) => path !== null && files.has(path))
      if (target) found.push({ target })
    }
    return found
  }
}

/* C and C++ */

function includeReader(files: Texts): Reader {
  const byName = Map.groupBy(files.keys(), nameOf)
  return (source, text) => {
    const found: Found[] = []
    for (const [, sign, name = ''] of text.matchAll(
      /^[ \t]*#[ \t]*include[ \t]*(["<])([^">\n]+)[">]/gm
    )) {
      const near = join(folderOf(source), name)
      if (sign === '"' && near !== null && files.has(near)) {
        found.push({ target: near })
        continue
      }
      // Include folders are set in the build, so the end of the path decides.
      const fitting = (byName.get(nameOf(name)) ?? []).filter(
        (path) => path === name || path.endsWith(`/${name}`)
      )
      if (fitting.length === 1) found.push({ target: fitting[0]! })
    }
    return found
  }
}
