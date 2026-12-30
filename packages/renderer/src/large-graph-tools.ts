/**
 * Shortcuts that only pay off in large graphs, and what graphs with cards need
 * later. `large-graphs.ts` loads this file, so import it nowhere else.
 */
export { labelIndexOf } from './label-index.js'
export { sortManyByWeight } from './many-label-order.js'
export { knownLabelOrder, manyLabelRanges } from './many-label-ranges.js'
export { pickCandidates } from './quick-pick.js'
export { drawMovedEdges } from './moved-edges.js'
export { changedArea } from './repaint-area.js'
export { keepRecords } from './kept-records.js'
export { createCameraScene } from './camera-scene.js'
export {
  coveringEdges,
  drawsTheSame,
  hasNames,
  isCard,
  onlyCardContentsChanged,
  withCardPictures
} from './card-contents.js'
export { askRules } from './rule-memory.js'
export { nextCards } from './card-steps.js'
export { createSleepingCards } from './sleeping-cards.js'
export { compareSource } from './source-changes.js'
export { createViewportRaster, sameContent } from './viewport-raster.js'
export {
  changedDrawings,
  createSharedSnapshot,
  keptDrawings
} from './kept-drawings.js'
