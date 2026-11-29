import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphResultList } from '@graphspotlight/interactions'
import { createVisitorApp } from '../../shared/app'

const app = createVisitorApp(
  document.querySelector<HTMLElement>('#app')!,
  'Vanilla'
)
const presenter = attachGraphResultList(app.results, {
  label: 'Original services and relationships',
  onActivate: app.activate
})
app.setPresenters(
  (rows) => presenter.update(rows),
  () => {}
)
const engine = createGraphEngine({
  graph: app.graph,
  theme: app.theme,
  renderer: app.rendererFactory()
})
app.install(engine, app.overlay)
engine.mount(app.overlay)
window.addEventListener(
  'pagehide',
  () => {
    presenter.dispose()
    app.retire()
    engine.destroy()
    app.dispose()
  },
  { once: true }
)
