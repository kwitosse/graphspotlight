import { Example } from '../Example'
import { TourPdf } from './TourPdf'
import source from './TourPdf?raw'

export default {
  title: 'Editing, import and export/Image and print export',
  id: 'tour-pdf'
}

export const DownloadAsPdf = {
  name: 'Download a graph as PDF',
  render: () => (
    <Example
      title="Download a graph as PDF"
      lead="The browser makes the file. Lines stay sharp at any size and you can search for every name."
      hint="Download the PDF, zoom in and search for 東京."
      source={source}
      guide="../docs/concepts/pdf-export.html"
    >
      <TourPdf />
    </Example>
  )
}
