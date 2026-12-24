import type { Tree } from './resolve'
import sample from './sample.json'

/** A saved tree, so that the page asks npm nothing before you search. */
export const sampleTree = sample as unknown as Tree
export const sampleDate = sample.date
