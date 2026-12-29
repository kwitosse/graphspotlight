import type { RenderSnapshot } from '@graphspotlight/renderer'

export function simulationGeometryToken(snapshot: RenderSnapshot): string {
  return JSON.stringify([
    snapshot.nodes.map((node) => [
      node.key,
      node.radius,
      node.size.width,
      node.size.height,
      node.style.shape,
      node.style.visible
    ]),
    snapshot.labels.map((label) => [
      label.id,
      label.style.fontFamily,
      label.style.fontSize,
      label.style.fontWeight,
      label.style.maxWidth,
      label.style.maxLines,
      label.style.lineHeight,
      label.style.ellipsis,
      label.style.direction,
      label.style.backgroundPadding,
      label.style.backgroundInsets?.top,
      label.style.backgroundInsets?.right,
      label.style.backgroundInsets?.bottom,
      label.style.backgroundInsets?.left,
      label.style.visible
    ])
  ])
}
