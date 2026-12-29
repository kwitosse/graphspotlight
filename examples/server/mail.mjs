// Draws last night's failed jobs and everything that waited for them, and puts
// the picture into an e-mail.
import {
  renderGraphToImage,
  renderGraphToSvg
} from '@graphspotlight/engine/server'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Buffer } from 'node:buffer'

import * as canvas from '@napi-rs/canvas'

const FAILED = '#dc2626'
const WAITING = '#f59e0b'

const jobs = [
  { id: 'orders', label: 'Load orders', status: 'ok' },
  { id: 'customers', label: 'Load customers', status: 'ok' },
  { id: 'payments', label: 'Load payments', status: 'failed' },
  { id: 'revenue', label: 'Revenue', status: 'waiting' },
  { id: 'segments', label: 'Segments', status: 'ok' },
  { id: 'dashboard', label: 'Sales dashboard', status: 'waiting' },
  { id: 'newsletter', label: 'Newsletter', status: 'ok' }
]
const steps = [
  ['orders', 'revenue'],
  ['payments', 'revenue'],
  ['customers', 'segments'],
  ['orders', 'segments'],
  ['revenue', 'dashboard'],
  ['segments', 'dashboard'],
  ['segments', 'newsletter']
]

/** The same options for both formats. */
function picture(fonts) {
  const color = (status, fill) => ({
    id: status,
    when: (node) => node.data?.status === status,
    appearance: { node: { fill, stroke: fill } }
  })
  return {
    graph: {
      nodes: jobs.map(({ id, label, status }) => ({
        id,
        label,
        data: { status }
      })),
      edges: steps.map(([source, target]) => ({ source, target }))
    },
    layout: createHierarchicalLayout({ direction: 'LR' }),
    theme: {
      node: { fitLabel: true, shape: 'rounded-rect', fill: '#15803d' },
      label: { fill: '#ffffff' }
    },
    styleRules: { nodes: [color('failed', FAILED), color('waiting', WAITING)] },
    fonts,
    // The picture is as large as the graph.
    trim: true
  }
}

export async function drawJobs(fonts = []) {
  const options = picture(fonts)
  return {
    svg: await renderGraphToSvg(options),
    png: await renderGraphToImage({ ...options, canvas })
  }
}

/** An e-mail as a file. The picture is part of it, so nothing has to load. */
export function createMail(png) {
  const failed = jobs.filter(({ status }) => status === 'failed')
  const names = failed.map(({ label }) => label).join(', ')
  const boundary = 'graph-mail'
  const lines = [
    'From: Jobs <jobs@example.com>',
    'To: Data team <data@example.com>',
    `Subject: ${failed.length} job failed last night`,
    'X-Unsent: 1',
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    '',
    `<p>Failed: ${names}. Jobs in orange wait for it.</p>`,
    // Half the pixels: the picture then is sharp on every screen.
    `<img src="cid:graph" width="${Math.round(png.displayWidth)}" alt="Jobs of last night. Failed: ${names}">`,
    '',
    `--${boundary}`,
    'Content-Type: image/png',
    'Content-Transfer-Encoding: base64',
    'Content-ID: <graph>',
    'Content-Disposition: inline; filename="graph.png"',
    '',
    ...Buffer.from(png.data)
      .toString('base64')
      .match(/.{1,76}/g),
    `--${boundary}--`,
    ''
  ]
  return lines.join('\r\n')
}
