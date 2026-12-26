import { Chrome, Source } from './Chrome'
import { readExchangePackages } from './recipes/exchange-package-metadata'
import source from './recipes/exchange-package-metadata?raw'

export default {
  title: 'API reference/Import and export packages',
  id: 'exchange-package-metadata',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareExports = {
  name: 'Compare import and export packages',
  render: function ExchangePackageMetadata() {
    const packages = readExchangePackages()
    return (
      <Chrome>
        <h1>Compare import and export packages</h1>
        <p>
          Each package has one function to read a graph and one to write it.
        </p>
        <table>
          <caption>Import and export functions</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Read</th>
              <th scope="col">Write</th>
            </tr>
          </thead>
          <tbody>
            {packages.map(({ name, read, write }) => (
              <tr key={name}>
                <th scope="row">
                  <code>{name}</code>
                </th>
                <td>
                  <code>{read}</code>
                </td>
                <td>
                  <code>{write}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Source source={source} />
      </Chrome>
    )
  }
}
