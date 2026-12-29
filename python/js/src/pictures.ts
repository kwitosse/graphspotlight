import {
  exportGraphImage,
  exportGraphSvg,
  type CanvasGraphRenderer
} from '@graphspotlight/renderer'
import { exportGraphPdf } from '@graphspotlight/renderer/pdf'

type Renderer = CanvasGraphRenderer<never, never>

const PADDING = 32

export const getPng = (renderer: unknown): string =>
  exportGraphImage(renderer as Renderer, {
    scope: 'graph',
    scale: 'fit',
    pixelRatio: 2,
    padding: PADDING
  }).dataUrl

/** The whole graph as a data URL. */
export async function exportPicture(
  renderer: unknown,
  format: 'png' | 'svg' | 'pdf',
  title: string
): Promise<string> {
  if (format === 'png') return getPng(renderer)
  const options = { scope: 'graph', padding: PADDING } as const
  const blob =
    format === 'svg'
      ? new Blob([exportGraphSvg(renderer as Renderer, options).svg])
      : (
          await exportGraphPdf(renderer as Renderer, {
            ...options,
            ...(title && { title })
          })
        ).blob
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
