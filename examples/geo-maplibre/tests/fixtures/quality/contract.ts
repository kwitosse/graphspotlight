// Local Chromium + SwiftShader, four vCPUs, fixed 640×400 CSS px. Measure
// five post-initialization camera steps at each DPR (1 and 2). Budgets are
// milliseconds at the median, except the single initialization observation.
export const budgets = {
  initialization: 3000,
  mapFrame: 250,
  projection: 20,
  graphDraw: 40,
  picking: 20
} as const

export const cameraLongitudes = [179.85, 179.9, 179.95, 180, 180.05] as const
export const lifecycleCycles = 30
