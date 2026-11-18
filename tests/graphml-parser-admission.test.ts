import { checkXmlParserAdmission } from './helpers/xml-parser-admission.js'
import { expect, it } from 'vitest'

it('keeps the pinned XML parser conformance and chunk-boundary admission in the release unit gate', () => {
  expect(checkXmlParserAdmission()).toMatchObject({
    parser: '@federicocarboni/saxe@0.8.0',
    rejected: 21,
    chunkSizes: 5,
    nodeWithoutDom: true,
    rawLessThan: 'rejected',
    rawCdataEnd: 'rejected',
    escapedCdataEnd: 'preserved'
  })
})
