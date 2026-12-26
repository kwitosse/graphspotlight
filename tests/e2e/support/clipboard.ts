import type { BrowserContext, Frame, Page } from '@playwright/test'

/**
 * Clipboard checks that work in every Playwright browser.
 *
 * Only Chromium accepts the `clipboard-read`/`clipboard-write` permissions and
 * lets a test read the system clipboard back. Firefox and WebKit reject those
 * permission names, so there we record what the page hands to
 * `navigator.clipboard.writeText` (the native call still runs) and read that.
 */
export function clipboardPermissions(browserName: string): string[] {
  return browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []
}

export async function recordClipboardWrites(
  target: BrowserContext | Page
): Promise<void> {
  await target.addInitScript(() => {
    const clipboard = navigator.clipboard as Clipboard | undefined
    if (clipboard === undefined) return
    const native = clipboard.writeText.bind(clipboard)
    clipboard.writeText = async (text: string) => {
      ;(
        window as { __graphoraClipboardText?: string }
      ).__graphoraClipboardText = text
      await native(text)
    }
  })
}

export async function readClipboard(
  page: Page | Frame,
  browserName: string
): Promise<string | null> {
  if (browserName === 'chromium')
    return page.evaluate(() => navigator.clipboard.readText())
  return page.evaluate(
    () =>
      (window as { __graphoraClipboardText?: string })
        .__graphoraClipboardText ?? null
  )
}
