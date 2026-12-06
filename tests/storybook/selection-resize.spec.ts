import { test } from '@playwright/test'
import {
  checkSelectionResize,
  selectionResizeId
} from './selection-resize-check.mjs'

test('selection-resize preserves the frame anchor, ports and atomic history', async ({
  page
}) => {
  await page.goto('/storybook/iframe.html?id=' + selectionResizeId)
  await checkSelectionResize(page)
})
