import { describe, expect, it } from 'vitest'

import { corePackageInfo, corePackageName } from '@graph-library/core'
import {
  interactionsPackageDependencies,
  interactionsPackageName
} from '@graph-library/interactions'
import {
  layoutsPackageDependencies,
  layoutsPackageName
} from '@graph-library/layouts'
import {
  reactPackageDependencies,
  reactPackageName
} from '@graph-library/react'
import {
  rendererPackageDependencies,
  rendererPackageName
} from '@graph-library/renderer'

describe('workspace package smoke test', () => {
  it('imports all planned package entrypoints', () => {
    expect(corePackageInfo).toEqual({
      name: '@graph-library/core',
      area: 'core'
    })
    expect(rendererPackageName).toBe('@graph-library/renderer')
    expect(layoutsPackageName).toBe('@graph-library/layouts')
    expect(interactionsPackageName).toBe('@graph-library/interactions')
    expect(reactPackageName).toBe('@graph-library/react')
  })

  it('links internal package dependencies through package imports', () => {
    expect(rendererPackageDependencies).toEqual([corePackageName])
    expect(layoutsPackageDependencies).toEqual([corePackageName])
    expect(interactionsPackageDependencies).toEqual([
      corePackageName,
      rendererPackageName
    ])
    expect(reactPackageDependencies).toEqual([
      corePackageName,
      rendererPackageName,
      layoutsPackageName,
      interactionsPackageName
    ])
  })
})
