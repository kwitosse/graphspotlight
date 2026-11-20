export function quickStartSources(framework) {
  const root = `examples/${framework}/quick-start`
  return [
    `${root}/index.html`,
    `${root}/src/style.css`,
    `${root}/src/main.${framework === 'react' ? 'tsx' : 'ts'}`,
    ...(framework === 'vanilla' ? [`${root}/src/mount-graph.ts`] : []),
    'examples/shared/quick-start.ts'
  ]
}
