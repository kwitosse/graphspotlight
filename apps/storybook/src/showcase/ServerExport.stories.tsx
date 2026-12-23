import { Example } from '../Example'
import source from './server-export/export-report.mjs?raw'
import { ServerExport } from './ServerExport'

export default {
  title: 'Editing, import and export/Image and print export',
  id: 'server-export'
}

export const ExportFromNode = {
  name: 'Create graph images on a server',
  render: () => (
    <Example
      title="Create graph images on a server"
      lead="A short Node.js script turns your data into a picture for reports, mails and print."
      hint="Open one of the three files, then copy the script below to make your own."
      source={source}
      guide="../docs/guides/headless-export.html"
    >
      <ServerExport />
    </Example>
  )
}
