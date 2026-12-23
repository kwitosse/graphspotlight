import { Chrome, Source } from './Chrome'
import { readExchangePackages } from './recipes/exchange-package-metadata'
import source from './recipes/exchange-package-metadata?raw'

export default {
  title: 'API reference/Package metadata',
  id: 'exchange-package-metadata',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareExports = {
  name: 'Read adapter package details',
  render: function ExchangePackageMetadata() {
    const packages = readExchangePackages()
    return (
      <Chrome>
        <h1>Read adapter package details</h1>
        <p>These values come from the adapters' public module exports.</p>
        <table>
          <caption>Adapter metadata exports</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Area</th>
              <th scope="col">Declared dependencies</th>
            </tr>
          </thead>
          <tbody>
            {packages.map(({ name, area, declaredDependencies }) => (
              <tr key={name}>
                <th scope="row">
                  <code>{name}</code>
                </th>
                <td>{area ?? '—'}</td>
                <td>{declaredDependencies.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Source source={source} />
      </Chrome>
    )
  }
}
