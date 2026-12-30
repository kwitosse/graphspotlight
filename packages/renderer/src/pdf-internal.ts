/**
 * What the PDF export shares with pictures that are made without a browser. In
 * `internal.ts`, some bundlers put this code into the first download of every
 * graph. It can change in any release and is not part of the public API.
 *
 * @packageDocumentation
 * @hidden
 */

export { FontFile } from './pdf/font-file.js'
export {
  standardFontName,
  standardFontWidth,
  winAnsiCode
} from './pdf/standard-fonts.js'
export { splitFamilies } from './pdf/text.js'
