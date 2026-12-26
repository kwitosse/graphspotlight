import { expect, test } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

test('two-sheet-print keeps scale and reciprocal edge references in a two-page PDF', async ({
  page,
  browserName
}, testInfo) => {
  await page.goto(
    '/storybook/iframe.html?id=two-sheet-print--follow-across-sheets'
  )
  const preview = page.getByTitle('Two-sheet print preview')
  const print = page.getByRole('button', { name: 'Print both sheets' })
  const frame = preview.contentFrame()
  await expect(print).toBeEnabled()
  await expect(
    frame.getByRole('heading', { name: 'Sheet 1 of 2 · West' })
  ).toBeVisible()
  await expect(
    frame.getByRole('heading', { name: 'Sheet 2 of 2 · East' })
  ).toBeVisible()

  const sheets = await frame.locator('.sheet').evaluateAll((sections) =>
    sections.map((sheet) => {
      const svg = sheet.querySelector('svg')!
      const { width, height, y } = svg.getBoundingClientRect()
      return {
        id: sheet.id,
        viewBox: svg.getAttribute('viewBox'),
        width,
        height,
        nodes: [...svg.querySelectorAll<SVGGraphicsElement>('[fill="#cce6ea"]')]
          .map((node) => {
            const box = node.getBBox()
            return [box.x + box.width / 2, box.y + box.height / 2]
          })
          .filter(
            ([x, nodeY]) => x > 0 && x < width && nodeY > 0 && nodeY < height
          ),
        refs: [...sheet.querySelectorAll('a')].map((a) => ({
          id: a.querySelector('strong')!.textContent,
          destination: a.querySelector('span')!.textContent,
          href: a.getAttribute('href'),
          y:
            a.getBoundingClientRect().top +
            a.getBoundingClientRect().height / 2 -
            y
        }))
      }
    })
  )
  expect(sheets).toEqual([
    {
      id: 'sheet-1',
      viewBox: '0 0 320 208',
      width: 320,
      height: 208,
      nodes: [
        [192, 56],
        [192, 152]
      ],
      refs: [
        {
          id: 'handoff-east',
          destination: 'Outgoing to sheet 2',
          href: '#sheet-2',
          y: 56
        },
        {
          id: 'return-west',
          destination: 'Incoming from sheet 2',
          href: '#sheet-2',
          y: 152
        }
      ]
    },
    {
      id: 'sheet-2',
      viewBox: '0 0 320 208',
      width: 320,
      height: 208,
      nodes: [
        [128, 56],
        [128, 152]
      ],
      refs: [
        {
          id: 'handoff-east',
          destination: 'Incoming from sheet 1',
          href: '#sheet-1',
          y: 56
        },
        {
          id: 'return-west',
          destination: 'Outgoing to sheet 1',
          href: '#sheet-1',
          y: 152
        }
      ]
    }
  ])

  const hash = () =>
    preview.evaluate(
      (element: HTMLIFrameElement) => element.contentWindow?.location.hash
    )
  await frame.locator('#sheet-1 a').first().click()
  await expect.poll(hash).toBe('#sheet-2')
  await frame.locator('#sheet-2 a').first().click()
  await expect.poll(hash).toBe('#sheet-1')

  await preview.evaluate((element: HTMLIFrameElement) => {
    element.contentWindow!.print = () => {
      element.dataset.printed = 'yes'
    }
  })
  await print.click()
  await expect(preview).toHaveAttribute('data-printed', 'yes')

  const markup = await preview.evaluate((element: HTMLIFrameElement) =>
    fetch(element.src).then((result) => result.text())
  )
  // Playwright writes PDF files only with Chromium.
  if (browserName === 'chromium') {
    const pdfPage = await page.context().newPage()
    try {
      await pdfPage.setContent(markup)
      await pdfPage.evaluate(async () => {
        await document.fonts.ready
      })
      const pdf = await pdfPage.pdf({
        path: testInfo.outputPath('two-sheet-print.pdf'),
        preferCSSPageSize: true,
        printBackground: true,
        scale: 1
      })
      const document = await PDFDocument.load(pdf)
      expect(document.getPageCount()).toBe(2)
      for (const sheet of document.getPages()) {
        const { width, height } = sheet.getSize()
        expect(Math.abs(width - (210 * 72) / 25.4)).toBeLessThan(1)
        expect(Math.abs(height - (148 * 72) / 25.4)).toBeLessThan(1)
      }
    } finally {
      await pdfPage.close()
    }
  }

  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'createTwoSheetPrintDocument'
  )
})
