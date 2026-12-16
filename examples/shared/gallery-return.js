// Inlined after the demo header. Keep the build-generated destination even
// when the caller supplies a URL, a fragment or unrecognised query parameters.
;(() => {
  const { document, location, URL } = globalThis
  const link = document.querySelector('.example-bar [data-gallery-filters]')
  if (!link || !document.referrer) return
  const source = new URL(document.referrer)
  const gallery = new URL(link.getAttribute('href'), location.href)
  if (
    source.origin !== location.origin ||
    (source.pathname !== gallery.pathname &&
      source.pathname !== gallery.pathname + 'index.html')
  )
    return

  const { section, task, features } = JSON.parse(link.dataset.galleryFilters)
  const query = source.searchParams.get('q')?.trim()
  if (query) gallery.searchParams.set('q', query)
  for (const [name, allowed] of [
    ['section', [section]],
    ['task', [task]],
    ['feature', features]
  ]) {
    const value = source.searchParams.get(name)
    if (allowed.includes(value)) gallery.searchParams.set(name, value)
  }
  if (gallery.search) link.href = gallery.href
})()
