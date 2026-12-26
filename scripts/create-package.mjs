import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import {
  mitLicense,
  packageMetadata,
  unpublishedFiles
} from './package-metadata.mjs'

const familyPattern =
  /^(adapter|node|edge|layer|export|theme)-[a-z0-9]+(?:-[a-z0-9]+)*$/
const folderPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

async function exists(file) {
  try {
    await stat(file)
    return true
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

/** Create only a new optional package; callers still own its accepted scope and public wiring. */
export async function createPackage(
  workspace,
  name,
  { dependencies = [], dryRun = false } = {}
) {
  if (
    typeof name !== 'string' ||
    (!familyPattern.test(name) &&
      !['analytics', 'editing', 'utils'].includes(name))
  ) {
    throw new Error(
      'Use an accepted optional package name, such as adapter-csv.'
    )
  }
  if (
    !Array.isArray(dependencies) ||
    dependencies.some(
      (dependency) =>
        typeof dependency !== 'string' ||
        !folderPattern.test(dependency) ||
        dependency === name
    )
  ) {
    throw new Error(
      'Dependencies must be existing local package names, without self-dependencies.'
    )
  }
  const localDependencies = [...new Set(dependencies)]
  const root = path.resolve(workspace)
  const packageName = `@graphspotlight/${name}`
  const destination = path.join(root, 'packages', name)
  if (await exists(destination))
    throw new Error(`Refusing existing package: ${name}`)

  const configFile = path.join(root, 'tsconfig.json')
  const baseFile = path.join(root, 'tsconfig.base.json')
  const config = JSON.parse(await readFile(configFile, 'utf8'))
  const base = JSON.parse(await readFile(baseFile, 'utf8'))
  const aliases = base?.compilerOptions?.paths
  if (
    !Array.isArray(config?.references) ||
    config.references.some((entry) => typeof entry?.path !== 'string') ||
    aliases === null ||
    typeof aliases !== 'object' ||
    Array.isArray(aliases)
  ) {
    throw new Error(
      'Expected existing TypeScript workspace references and path aliases.'
    )
  }
  if (
    Object.hasOwn(aliases, packageName) ||
    config.references.some(
      (entry) => path.resolve(root, entry.path) === destination
    )
  ) {
    throw new Error(`Refusing existing package wiring: ${name}`)
  }
  for (const dependency of localDependencies) {
    const folder = path.join(root, 'packages', dependency)
    const manifest = JSON.parse(
      await readFile(path.join(folder, 'package.json'), 'utf8')
    )
    if (
      manifest.name !== `@graphspotlight/${dependency}` ||
      !(await exists(path.join(folder, 'tsconfig.json')))
    ) {
      throw new Error(`Invalid local dependency: ${dependency}`)
    }
  }

  const area = familyPattern.exec(name)?.[1] ?? name
  const json = (value) => `${JSON.stringify(value, null, 2)}\n`
  const files = new Map([
    [`packages/${name}/LICENSE`, mitLicense],
    [
      `packages/${name}/package.json`,
      json({
        name: packageName,
        version: '0.0.0',
        ...packageMetadata(name),
        type: 'module',
        main: './dist/index.js',
        types: './dist/index.d.ts',
        exports: {
          '.': {
            types: './dist/index.d.ts',
            import: './dist/index.js',
            default: './dist/index.js'
          }
        },
        files: ['dist', ...unpublishedFiles, 'LICENSE'],
        scripts: { build: 'tsc -b', clean: 'tsc -b --clean && rimraf dist' },
        ...(localDependencies.length
          ? {
              dependencies: Object.fromEntries(
                localDependencies.map((dependency) => [
                  `@graphspotlight/${dependency}`,
                  'workspace:*'
                ])
              )
            }
          : {})
      })
    ],
    [
      `packages/${name}/tsconfig.json`,
      json({
        extends: '../../tsconfig.packages.json',
        compilerOptions: {
          composite: true,
          rootDir: 'src',
          outDir: 'dist',
          tsBuildInfoFile: 'dist/tsconfig.tsbuildinfo'
        },
        include: ['src/**/*.ts'],
        ...(localDependencies.length
          ? {
              references: localDependencies.map((dependency) => ({
                path: `../${dependency}`
              }))
            }
          : {})
      })
    ],
    [
      `packages/${name}/README.md`,
      `# ${packageName}\n\nPurpose:\n\n- Describe the accepted ${area} responsibility before implementation.\n\nDepends on:\n\n${localDependencies.map((dependency) => `- @graphspotlight/${dependency}`).join('\n') || '- No runtime dependencies.'}\n\nPublic entrypoint:\n\n- \`${packageName}\`\n\nExamples and non-goals:\n\n- Add focused usage, boundaries and verification evidence with the feature.\n`
    ],
    [
      `packages/${name}/src/index.ts`,
      `export const packageName = '${packageName}'\nexport const packageArea = '${area}'\n`
    ],
    [
      'tsconfig.json',
      json({
        ...config,
        references: [...config.references, { path: `./packages/${name}` }]
      })
    ],
    [
      'tsconfig.base.json',
      json({
        ...base,
        compilerOptions: {
          ...base.compilerOptions,
          paths: {
            ...aliases,
            [packageName]: [`packages/${name}/src/index.ts`]
          }
        }
      })
    ]
  ])
  if (!dryRun) {
    // Exclusive directory creation also refuses a package created since validation.
    await mkdir(destination)
    await mkdir(path.join(destination, 'src'))
    for (const [relative, contents] of files)
      await writeFile(path.join(root, relative), contents)
  }
  return { packageName, dryRun, files: [...files.keys()] }
}

async function main() {
  const [name, ...args] = process.argv.slice(2)
  let dependencies = []
  let dryRun = false
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--dry-run') dryRun = true
    else if (args[index] === '--depends' && args[index + 1])
      dependencies = args[++index].split(',')
    else
      throw new Error(
        'Usage: node scripts/create-package.mjs adapter-name [--depends core,renderer] [--dry-run]'
      )
  }
  const result = await createPackage(
    fileURLToPath(new URL('../', import.meta.url)),
    name,
    { dependencies, dryRun }
  )
  process.stdout.write(
    `${dryRun ? 'Would create' : 'Created'} ${result.packageName}:\n${result.files.map((file) => `- ${file}`).join('\n')}\n\nNext: implement the accepted API; wire focused tests/Vitest aliases, TypeDoc/API docs and examples; run pnpm install, formatting, build and the release gate. Review the Git diff. Approved Graphora MIT metadata was inherited; no publishing occurred.\n`
  )
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
