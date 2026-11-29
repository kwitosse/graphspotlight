import type { SavedViewPresentationCodec } from '@graphspotlight/engine'
import type { GeoSavedCamera } from './saved-state.js'

export interface GeoSavedModeOptions {
  readonly sourceScopeId: string
  readonly providerId: string
  readonly styleId: string
  readonly bindingId: string
  readonly initialCamera: GeoSavedCamera
  readonly codecId?: string
  readonly motion?: boolean
}
export interface GeoModeResult {
  readonly mode: 'topology' | 'geo'
  readonly sourceVersion: number
  readonly ready: boolean
}
export interface GeoWorkGuard {
  readonly signal: AbortSignal
  /** Check immediately before an app-owned source/layout publication. */
  isCurrent(): boolean
}
export interface GeoSavedModeHandle<N = unknown, E = unknown> {
  readonly disposed: boolean
  readonly codec: SavedViewPresentationCodec<N, E>
  getMode(): 'topology' | 'geo'
  setMode(mode: 'topology' | 'geo'): GeoModeResult
  resetGeo(): GeoModeResult
  captureWorkGuard(): GeoWorkGuard
  dispose(): void
}
