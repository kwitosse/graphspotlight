import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { parse, type Fields } from '../../examples/playground/src/parse'
import { type Graph, readGraph } from './graph'

const EXTENSIONS = ['.csv', '.tsv', '.json', '.mmd', '.mermaid', '.txt']
const MAX_BYTES = 4_000_000
// The view has eight colors. More distinct values are names, not groups.
const MAX_GROUPS = 8
const GROUP_NAMES =
  /^(group|type|kind|category|team|community|cluster|class|status|layer)$/i
const MAX_DETAILS = 12

export interface FileOptions {
  path: string
  color_by?: string | undefined
  size_by?: string | undefined
}

/** Reads a local file. Errors name the reason but never quote the content. */
export async function readGraphFile(
  options: FileOptions
): Promise<{ graph: Graph; notes: string[] }> {
  const file = path.resolve(options.path.replace(/^~(?=$|[\\/])/, homedir()))
  if (isRemote(file))
    throw new Error(
      'This tool only reads files on this computer. Copy the file here first.'
    )
  if (!EXTENSIONS.includes(path.extname(file).toLowerCase()))
    throw new Error(
      `This tool reads ${EXTENSIONS.join(', ')} files. For other files, read the content and call show_graph.`
    )
  const parsed = parse(await readText(file))
  const failure = parsed.issues.find(({ level }) => level === 'error')
  if (failure)
    throw new Error(
      'No graph found in this file. It needs a table with one row per edge and columns such as source and target, a JSON object with "nodes" and "edges", a Mermaid flowchart, or lines like "a -> b".'
    )

  const attributes = new Map<string, Set<string>>()
  for (const { data } of parsed.nodes)
    for (const [name, value] of Object.entries(data)) {
      const values = attributes.get(name) ?? new Set()
      values.add(String(value))
      attributes.set(name, values)
    }
  for (const option of ['color_by', 'size_by'] as const) {
    const name = options[option]
    if (name && !attributes.has(name))
      throw new Error(
        `${option}: the nodes have no attribute "${name}". ${available(attributes)}`
      )
  }
  const color =
    options.color_by ??
    [...attributes].find(
      ([name, values]) =>
        GROUP_NAMES.test(name) && values.size > 1 && values.size <= MAX_GROUPS
    )?.[0]

  const graph = readGraph({
    title: path.basename(file),
    layout: parsed.format === 'mermaid' ? 'layers' : 'force',
    direction: parsed.direction,
    directed: parsed.edges.some(({ directed }) => directed),
    nodes: parsed.nodes.map(({ id, label, data }) => ({
      id,
      label,
      group: color ? data[color] : undefined,
      size: options.size_by ? data[options.size_by] : undefined,
      details: details(data)
    })),
    edges: parsed.edges
  })
  const notes = parsed.issues.map(({ message }) => message)
  notes.push(available(attributes))
  return { graph, notes }
}

/**
 * Windows signs in to the computer that a path like `\\name\folder` names, so
 * a path from a stranger's text could hand over the user's password hash. The
 * Linux folders of this computer have such paths as well and stay readable.
 */
export const isRemote = (file: string) =>
  /^[\\/]{2}(?!(?:wsl\$|wsl\.localhost)[\\/])/i.test(file)

async function readText(file: string): Promise<string> {
  const handle = await open(file).catch((error: NodeJS.ErrnoException) => {
    throw new Error(
      error.code === 'ENOENT'
        ? `There is no file at ${file}. Use an absolute path.`
        : `The file ${file} cannot be read (${error.code}).`
    )
  })
  try {
    const stat = await handle.stat()
    if (!stat.isFile()) throw new Error(`${file} is not a file.`)
    if (stat.size > MAX_BYTES)
      throw new Error(`${file} is larger than ${MAX_BYTES / 1_000_000} MB.`)
    return await handle.readFile('utf8')
  } finally {
    await handle.close()
  }
}

const available = (attributes: ReadonlyMap<string, unknown>) =>
  attributes.size > 0
    ? `Node attributes for color_by and size_by: ${[...attributes.keys()].slice(0, 20).join(', ')}.`
    : 'The nodes in this file have no attributes.'

function details(data: Fields): string | undefined {
  const lines = Object.entries(data)
    .slice(0, MAX_DETAILS)
    .map(([name, value]) => `${name}: ${String(value).slice(0, 200)}`)
  return lines.join('\n') || undefined
}
