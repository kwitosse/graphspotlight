import assert from 'node:assert/strict'
import process from 'node:process'
import { SaxNamespaceParser } from '@federicocarboni/saxe'
function parse(xml, chunk = 4096) {
  const texts = [],
    attrs = []
  const parser = new SaxNamespaceParser(
    {
      startTag(name, attributes) {
        for (const [name, value] of attributes)
          attrs.push([name.namespace, name.localName, value])
      },
      endTag() {},
      text(value) {
        texts.push(value)
      }
    },
    {
      dtd: 'prohibit',
      incrementalText: true,
      maxElementDepth: 16,
      maxNameLength: 4096,
      maxTextLength: 131072,
      maxAttributesLength: 65536
    }
  )
  for (let offset = 0; offset < xml.length; offset += chunk)
    parser.parse(xml.slice(offset, offset + chunk), { stream: true })
  parser.parse()
  return { text: texts.join(''), attrs }
}
const bad = [
  '<r a="1" a="2"/>',
  '<r xmlns:p="u" xmlns:q="u" p:a="1" q:a="2"/>',
  '<p:r/>',
  '<r xmlns:xml="wrong"/>',
  '<r xmlns:p="" p:a="1"/>',
  '<r>\u0000</r>',
  '<r>&#0;</r>',
  '<r a="&#xD800;"/>',
  '<r><!-- a--b --></r>',
  '<r><![CDATA[broken</r>',
  '<r/><r/>',
  '<r/>junk',
  '<r><a></r>',
  '<r>',
  '<!DOCTYPE r SYSTEM "https://example.invalid/x"><r/>',
  '<!DOCTYPE r [<!ENTITY a "boom">]><r>&a;</r>',
  '<r>&unknown;</r>',
  '<r a=unquoted/>',
  '<r/><!---->tail',
  '<r a="x<y"/>',
  '<r>a]]>b</r>'
]
for (const xml of bad) assert.throws(() => parse(xml), xml)
const valid =
  '<?xml version="1.0"?><r xmlns="urn:r" xmlns:p="urn:p" a="x\ty\nz&#9;q&#10;w&lt;"><p:a>é😀 &amp; &#x41;<![CDATA[<ok>]]>]]&gt;</p:a></r>'
for (const chunk of [1, 2, 3, 7, 4096]) {
  const result = parse(valid, chunk)
  assert.equal(result.text, 'é😀 & A<ok>]]>')
  assert.deepEqual(
    result.attrs.find((a) => a[1] === 'a'),
    [undefined, 'a', 'x y z\tq\nw<']
  )
}
assert.equal(parse('<r>' + 'a'.repeat(120000) + '</r>').text.length, 120000)
assert.throws(() => parse('<r>' + 'a'.repeat(140000) + '</r>'))
assert.throws(() => parse('<r a="' + 'x'.repeat(140000) + '"/>'))
process.stdout.write(
  JSON.stringify(
    {
      parser: '@federicocarboni/saxe@0.8.0',
      rejected: bad.length,
      chunkSizes: 5,
      attributeNormalization:
        'literal whitespace normalizes; references preserved',
      rawLessThan: 'rejected',
      rawCdataEnd: 'rejected',
      escapedCdataEnd: 'preserved',
      nodeWithoutDom: typeof document === 'undefined',
      rootAttributes: parse('<r xmlns="urn:r" xmlns:p="urn:p"/>').attrs
    },
    null,
    2
  ) + '\n'
)
