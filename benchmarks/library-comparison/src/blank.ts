import { runPage } from './page'

// Draws nothing. Its frame rate is the ceiling of the display and browser.
runPage(async ({ camera }) => {
  let current = camera
  return {
    getCamera: () => current,
    setCamera: (next) => void (current = next),
    onRender: () => undefined
  }
})
