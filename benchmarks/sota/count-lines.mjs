/** Lines inside each top-level function, without comments and blank lines. */
export function countLines(source) {
  const result = {}
  let name
  for (const line of source.split('\n')) {
    const [, start] = /^function (\w+)\(/.exec(line) ?? []
    if (start) {
      name = start
      result[name] = 0
    } else if (line === '}') name = undefined
    else if (name && line.trim() && !/^\s*(\/\/|\/?\*)/.test(line))
      result[name]++
  }
  return result
}
