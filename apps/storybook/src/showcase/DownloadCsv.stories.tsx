import { Example } from '../Example'
import { DownloadCsv } from './DownloadCsv'
import source from './DownloadCsv?raw'

export default {
  title: 'Editing, import and export/Lists and tables',
  id: 'download-csv'
}

export const DownloadWhatYouSee = {
  name: 'Download what you see as CSV',
  render: () => (
    <Example
      title="Download what you see as CSV"
      lead="Filter the graph first. The files for your spreadsheet hold exactly the visible part."
      hint="Switch to “Asia”, compare the table and download deliveries.csv."
      source={source}
      guide="../docs/guides/csv-import.html"
    >
      <DownloadCsv />
    </Example>
  )
}
