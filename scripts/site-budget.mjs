import assert from 'node:assert/strict'

export const SITE_LIMIT_BYTES = 200 * 1024 * 1024

/** The standalone build caps the unpacked site without depending on a VPS. */
export function assertSiteBudget(totalBytes) {
  assert.ok(
    Number.isSafeInteger(totalBytes) && totalBytes >= 0,
    'Artifact size must be a nonnegative safe integer.'
  )
  assert.ok(
    totalBytes <= SITE_LIMIT_BYTES,
    `Artifact is ${totalBytes} bytes; limit is ${SITE_LIMIT_BYTES / 1024 / 1024} MiB.`
  )
}
