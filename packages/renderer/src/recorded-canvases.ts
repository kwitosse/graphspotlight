/**
 * Canvases that a recording copies. They always hold the whole picture, also
 * while the page would show a moved one in front of them.
 */
export const recordedCanvases = new WeakSet<HTMLCanvasElement>()
