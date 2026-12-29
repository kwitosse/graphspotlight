/** The id of the node that stands for a closed view group. */
export const groupViewNodeId = (id: string): string =>
  JSON.stringify(['graphora', 'group', id])

const GROUP_NODE_PREFIX = '["graphora","group",'

/** Whether a node key stands for a closed group instead of a source node. */
export const isGroupViewNode = (key: string): boolean =>
  key.startsWith(GROUP_NODE_PREFIX)
