import { describe, expect, it } from 'vitest'

import { corePackageInfo, corePackageName } from '@graphora/core'
import {
  interactionsPackageDependencies,
  interactionsPackageName
} from '@graphora/interactions'
import {
  layoutsPackageDependencies,
  layoutsPackageName
} from '@graphora/layouts'
import { reactPackageDependencies, reactPackageName } from '@graphora/react'
import {
  rendererPackageDependencies,
  rendererPackageName
} from '@graphora/renderer'

describe('workspace package smoke test', () => {
  it('imports all planned package entrypoints', () => {
    expect(corePackageInfo).toEqual({
      name: '@graphora/core',
      area: 'core'
    })
    expect(rendererPackageName).toBe('@graphora/renderer')
    expect(layoutsPackageName).toBe('@graphora/layouts')
    expect(interactionsPackageName).toBe('@graphora/interactions')
    expect(reactPackageName).toBe('@graphora/react')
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
