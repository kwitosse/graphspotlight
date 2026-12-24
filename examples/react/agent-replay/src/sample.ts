import type { Run } from './run'
import sample from './sample.json'

/** The run that plays when the page opens. */
export const sampleRun = sample as unknown as Run
/** False while the sample is a staged run instead of a recording. */
export const isRecorded: boolean = sample.recorded
