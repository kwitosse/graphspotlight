import { useMemo, useState } from 'react'
import { createIndentedLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

const paths = [
  'website',
  'website/pages',
  'website/pages/home.html',
  'website/pages/about.html',
  'website/pages/blog',
  'website/pages/blog/first-post.html',
  'website/pages/blog/summer.html',
  'website/images',
  'website/images/logo.svg',
  'website/images/team.jpg',
  'website/styles',
  'website/styles/main.css',
  'website/readme.md'
]
type File = { parent: string | null; folder: boolean }
const nodes = paths.map((path) => {
  const cut = path.lastIndexOf('/')
  return card<File>(
    path,
    {
      parent: cut < 0 ? null : path.slice(0, cut),
      folder: paths.some((other) => other.startsWith(path + '/'))
    },
    path.slice(cut + 1)
  )
})
const layout = createIndentedLayout<File>({ parentId: 'parent', nodeGap: 8 })
const rendererFactory = cardRenderer<File>()

export function FolderList() {
  const look = useLook()
  const [closed, setClosed] = useState<string[]>([])
  const graph = useMemo(() => {
    const visible = nodes.filter(
      ({ id }) => !closed.some((folder) => id.startsWith(folder + '/'))
    )
    return {
      nodes: visible,
      edges: visible.slice(1).map(({ id, data }) => ({
        id,
        source: data.parent!,
        target: id
      }))
    }
  }, [closed])
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'kind',
          appearance: ({ id, data }: { id: string | number; data?: File }) =>
            cardStyle(
              look.tones[
                !data!.folder
                  ? 'gray'
                  : closed.includes(String(id))
                    ? 'amber'
                    : 'blue'
              ]
            )
        }
      ],
      edges: [{ id: 'plain', appearance: { edge: { arrow: { end: false } } } }]
    }),
    [look, closed]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Folders and files of a website"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false, selection: false }}
        fitToViewOnLayout={{ padding: 16, extent: 'rendered' }}
        onNodeClick={({ nodeId, data }) => {
          const id = String(nodeId)
          if (data?.folder)
            setClosed((all) =>
              all.includes(id) ? all.filter((it) => it !== id) : [...all, id]
            )
        }}
      />
      <p className="status" role="status">
        {graph.nodes.length} of {nodes.length} entries are visible.
      </p>
    </>
  )
}
