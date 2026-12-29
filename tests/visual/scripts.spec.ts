import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type { ScriptText } from './scripts-page'

// The fonts differ between machines, so there are no stored references. The
// browser lays out the same text with the same fonts beside the label instead.
const texts: Record<string, ScriptText> = {
  umlauts: { text: 'Größe Äpfel Ångström' },
  'combined accents': { text: 'Cafe\u0301 o\u0308l' },
  ligatures: { text: 'office fluffy' },
  Greek: { text: 'Ελλάδα' },
  Cyrillic: { text: 'Київ Йод' },
  Vietnamese: { text: 'Tiếng Việt' },
  Chinese: { text: '数据库服务' },
  Japanese: { text: '東京スカイツリー' },
  Korean: { text: '서울 특별시' },
  Arabic: { text: 'قاعدة البيانات' },
  Hebrew: { text: 'שלום עולם' },
  'Arabic with numbers': { text: 'خادم 123 (API)' },
  Hindi: { text: 'नमस्ते क्षत्रिय' },
  Thai: { text: 'ระบบชำระเงิน' },
  emoji: { text: '🚀 👩‍💻 👍🏽 🇩🇪' },
  'wrapped English': { text: 'the payment service of Europe', maxWidth: 150 },
  'wrapped hyphens': { text: 'payment-gateway-service', maxWidth: 170 },
  'wrapped Chinese': {
    text: '数据库服务，处理「订单」和付款。完成',
    maxWidth: 125
  },
  'wrapped Japanese': {
    text: '東京都庁舎。新宿区にある（本社）です',
    maxWidth: 100
  },
  'wrapped Korean': {
    text: '서울 특별시 중구 세종대로',
    maxWidth: 130,
    keepWords: true
  },
  'wrapped Arabic': { text: 'قاعدة البيانات الرئيسية للعملاء', maxWidth: 130 },
  'bold and usual': { text: ['Payment ', 'gateway', ' in Köln'] },
  'bold Arabic': { text: ['قاعدة ', 'البيانات', ' الرئيسية'] },
  'bold Hebrew with English': { text: ['שלום ', 'ACME ', 'עולם'] },
  'English with bold Hebrew': { text: ['Shop: ', 'שלום ', 'עולם', ' 24'] },
  'wrapped bold Chinese': {
    text: ['数据库服务，处理', '「订单」和', '付款。'],
    maxWidth: 125
  },
  'wrapped bold English': {
    text: ['the ', 'payment service', ' of Europe'],
    maxWidth: 150
  },
  'wrapped Thai': { text: 'ระบบชำระเงินออนไลน์', maxWidth: 110 }
}

let script: string
test.beforeAll(async () => {
  script = await bundle('scripts-page.ts')
})
test.use({ deviceScaleFactor: 2 })

const picture = async (page: Page) =>
  `data:image/png;base64,${(await page.screenshot()).toString('base64')}`

for (const [name, text] of Object.entries(texts))
  test(`${name}: a label looks like the browser's own text`, async ({
    page
  }) => {
    await page.setContent(
      '<style>body{margin:0;background:#fff}#graph{position:relative;width:640px;height:480px}</style><div id="graph"></div>'
    )
    await page.addScriptTag({ content: script })
    if (text.maxWidth !== undefined && typeof text.text === 'string') {
      const lines = await page.evaluate(
        (value) => window.scripts.browserLines(value),
        text
      )
      expect(lines.length).toBeGreaterThan(1)
      expect(
        await page.evaluate((value) => window.scripts.labelLines(value), text)
      ).toEqual(lines)
    }
    await page.evaluate((value) => window.scripts.drawElement(value), text)
    const own = await picture(page)
    await page.evaluate((value) => window.scripts.drawLabel(value), text)
    // A fade at the start ends.
    await page.waitForTimeout(400)
    const { different, sizes } = await page.evaluate(
      ([a, b]) => window.scripts.compare(a, b),
      [own, await picture(page)] as const
    )
    for (const size of sizes) expect(Math.abs(size)).toBeLessThanOrEqual(2)
    expect(different).toBeLessThan(0.03)
  })
