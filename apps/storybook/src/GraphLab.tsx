import { Source } from './Chrome'
import { LinkUtilization } from './showcase/LinkUtilization'
import source from './showcase/LinkUtilization?raw'
import { ServiceMap } from './showcase/ServiceMap'

/** Graphs that Storybook draws on the page itself, without a frame. */
export function GraphLab({ pipes = false }: { pipes?: boolean }) {
  if (!pipes) return <ServiceMap />
  return (
    <>
      <LinkUtilization />
      <Source label="Show code" source={source} />
    </>
  )
}
