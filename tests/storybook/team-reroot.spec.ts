import { test } from '@playwright/test'
import { checkTeamReroot, teamRerootId } from './team-reroot-check.mjs'

test('team-reroot moves the visual root and preserves source arrows and selection', async ({
  page
}) => {
  await page.goto('/storybook/iframe.html?id=' + teamRerootId)
  await checkTeamReroot(page)
})
