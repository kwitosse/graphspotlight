import { expect, test } from '@playwright/test'

test('plain-text annotations keep drafts through unrelated changes and expose stale reanchor conflicts', async ({
  page
}) => {
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const sourceVersion = await page
    .locator('#edge-style-status')
    .getAttribute('data-source-version')
  await page
    .getByRole('button', { name: 'Open annotation editor', exact: true })
    .click()
  const controls = page.getByRole('region', {
    name: 'Annotation controls',
    exact: true
  })
  const editor = page.getByRole('region', {
    name: 'Graph annotations',
    exact: true
  })
  const full = 'Full note <script>not HTML</script> 世界 אבג'
  await controls.getByLabel('New annotation text', { exact: true }).fill(full)
  await controls
    .getByRole('button', { name: 'Create annotation', exact: true })
    .click()
  await editor
    .getByRole('button', { name: 'Edit annotation note-1', exact: true })
    .click()
  const draft = editor.getByLabel('Annotation text: note-1', { exact: true })
  await draft.fill('Unsaved draft')
  await page.evaluate(() => {
    const root = document.querySelector('[aria-label="Annotation controls"]')!
    const inputs = root.querySelectorAll('input')
    inputs[0].value = 'note-2'
    for (const button of root.querySelectorAll('button'))
      if (button.textContent === 'Create annotation') button.click()
  })
  await expect(draft).toHaveValue('Unsaved draft')
  await expect(draft).toBeFocused()
  await expect(editor.locator('pre')).toHaveCount(2)
  await page.evaluate(() => {
    const root = document.querySelector('[aria-label="Annotation controls"]')!
    root.querySelector('input')!.value = 'note-1'
    root.querySelector('select')!.value = 'world'
    for (const button of root.querySelectorAll('button'))
      if (button.textContent === 'Reanchor annotation') button.click()
  })
  await expect(editor.getByRole('status')).toContainText('Changed elsewhere')
  await expect(
    editor.getByRole('button', { name: 'Save annotation', exact: true })
  ).toBeDisabled()
  await expect(draft).toHaveValue('Unsaved draft')
  await expect(draft).toBeFocused()
  await editor
    .getByRole('button', { name: 'Reload annotation', exact: true })
    .click()
  await expect(draft).toHaveValue(full)
  await draft.fill(full + '\nSaved by keyboard')
  await draft.press('Tab')
  await expect(
    editor.getByRole('button', { name: 'Save annotation', exact: true })
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(editor.getByRole('status')).toContainText('Annotation saved')
  await expect(editor.locator('pre').first()).toContainText('Saved by keyboard')
  await expect(editor.locator('script')).toHaveCount(0)
  const createdVersion = await controls
    .locator(':scope > output')
    .getAttribute('data-source-version')
  expect(createdVersion).toBe(sourceVersion)
  await draft.fill('Discard me')
  await draft.press('Escape')
  await expect(draft).toHaveValue(full + '\nSaved by keyboard')
  await editor
    .getByRole('button', { name: 'Delete annotation', exact: true })
    .click()
  await expect(editor.locator('pre')).toHaveCount(1)
})

test('node, edge and world notes export through their layer and persist beside saved views', async ({
  page
}) => {
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page
    .getByRole('button', { name: 'Open annotation editor', exact: true })
    .click()
  const controls = page.getByRole('region', {
    name: 'Annotation controls',
    exact: true
  })
  for (const [id, kind, owner, text] of [
    ['node-note', 'node', 'ingest', 'Node research'],
    ['edge-note', 'edge', 'ingest-normalize', 'Edge research'],
    ['world-note', 'world', '', 'World research']
  ] as const) {
    await controls.getByLabel('Note ID', { exact: true }).fill(id)
    await controls
      .getByRole('combobox', { name: 'Anchor kind', exact: true })
      .selectOption(kind)
    await controls.getByLabel('Source owner ID', { exact: true }).fill(owner)
    await controls.getByLabel('New annotation text', { exact: true }).fill(text)
    await controls
      .getByRole('button', { name: 'Create annotation', exact: true })
      .click()
  }
  await controls
    .getByRole('button', { name: 'Capture view and notes', exact: true })
    .click()
  const envelope = controls.getByLabel('Saved view and annotation JSON', {
    exact: true
  })
  const captured = JSON.parse(await envelope.inputValue())
  expect(captured.annotations.annotations).toHaveLength(3)
  expect(captured.view).not.toHaveProperty('annotations')
  await page
    .getByRole('button', { name: 'Export standalone SVG', exact: true })
    .click()
  const vector = await page
    .locator('#export-status')
    .evaluate((output: HTMLOutputElement) => ({
      svg: output.dataset.svg!,
      metadata: JSON.parse(output.dataset.metadata!)
    }))
  expect(vector.metadata.includedLayerIds).toContain('investigation-notes')
  expect(vector.svg).toContain('Node research')
  expect(vector.svg).toContain('Edge research')
  expect(vector.svg).toContain('World research')
  expect(vector.svg).toContain('text-anchor="middle"')
  await page
    .getByRole('button', { name: 'Export whole graph 3×', exact: true })
    .click()
  const bitmap = await page
    .locator('#export-status')
    .evaluate(async (output: HTMLOutputElement) => {
      const image = new Image()
      image.src = output.dataset.imageUrl!
      await image.decode()
      return {
        width: image.naturalWidth,
        metadata: JSON.parse(output.dataset.metadata!)
      }
    })
  expect(bitmap.metadata.includedLayerIds).toContain('investigation-notes')
  expect(bitmap.width).toBe(bitmap.metadata.width)
  const editor = page.getByRole('region', {
    name: 'Graph annotations',
    exact: true
  })
  await editor
    .getByRole('button', { name: 'Edit annotation node-note', exact: true })
    .click()
  await editor
    .getByRole('button', { name: 'Delete annotation', exact: true })
    .click()
  await expect(editor.locator('pre')).toHaveCount(2)
  await controls
    .getByRole('button', { name: 'Restore view and notes', exact: true })
    .click()
  await expect(editor.locator('pre')).toHaveCount(3)
  captured.annotations.version = 999
  await envelope.fill(JSON.stringify(captured))
  await controls
    .getByRole('button', { name: 'Restore view and notes', exact: true })
    .click()
  await expect(controls.locator(':scope > output')).toContainText(
    'Unsupported annotation document version'
  )
  await expect(editor.locator('pre')).toHaveCount(3)
})
