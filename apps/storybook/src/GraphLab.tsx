import { LinkUtilization } from './showcase/LinkUtilization'
import { ServiceMap } from './showcase/ServiceMap'

/** Graphs that Storybook draws on the page itself, without a frame. */
export function GraphLab({ pipes = false }: { pipes?: boolean }) {
  return pipes ? <LinkUtilization /> : <ServiceMap />
}
