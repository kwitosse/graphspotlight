import type { GraphNode, RawGraph } from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import {
  createGraphEngine,
  createGroupBackgroundLayer,
  type GraphEngine,
  type GraphViewGroup
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import './group-membership-edit.css'

type Service = { readonly groupId: string }

const serviceId = 'ledger-worker'
const groupDirectory = [
  { id: 'billing', label: 'Billing', canReceive: true },
  { id: 'reporting', label: 'Reporting', canReceive: true },
  { id: 'audit', label: 'Audit', canReceive: false }
] as const

export function groupMembershipFixture(): RawGraph<Service> {
  return {
    nodes: [
      {
        id: 'billing-api',
        label: 'Billing API',
        data: { groupId: 'billing' },
        position: { x: -95, y: -25 }
      },
      {
        id: serviceId,
        label: 'Ledger worker',
        data: { groupId: 'billing' },
        position: { x: 0, y: 45 }
      },
      {
        id: 'reporting-api',
        label: 'Reporting API',
        data: { groupId: 'reporting' },
        position: { x: 95, y: -25 }
      },
      {
        id: 'audit-log',
        label: 'Audit log',
        data: { groupId: 'audit' },
        position: { x: 0, y: -94 }
      }
    ],
    edges: [
      {
        id: 'ledger-jobs',
        source: 'billing-api',
        target: serviceId,
        directed: true
      }
    ]
  }
}

export function createGroupMembershipEditor(engine: GraphEngine<Service>) {
  const { store } = engine
  const history = createEditHistory(store, { limit: 12 })
  const groups = (): GraphViewGroup[] => [
    { id: 'platform', label: 'Platform' },
    ...groupDirectory.map(({ id, label }) => ({
      id,
      label,
      parentId: 'platform',
      nodeIds: store
        .getNodes()
        .filter((node) => node.data?.groupId === id)
        .map((node) => node.id)
    }))
  ]
  function refreshGroups() {
    const result = engine.setViewGroups({ groups: groups() })
    if (!result.ok) throw result.error
  }
  refreshGroups()

  let draft: GraphNode<Service> | undefined
  const refusal = (message: string) => ({ ok: false as const, message })

  return {
    groups,
    historyState: () => history.getState(),
    hasDraft: () => draft !== undefined,
    begin() {
      draft = store.getNode(serviceId)
      return draft?.data?.groupId
    },
    cancel() {
      draft = undefined
    },
    apply(targetId: string) {
      if (!draft) return refusal('Open the move form first.')
      const node = store.getNode(serviceId)
      if (!node || node !== draft || !node.data) {
        draft = undefined
        return refusal('Ledger worker changed. Reopen the move form.')
      }
      const source = groupDirectory.find(({ id }) => id === node.data?.groupId)
      if (!source?.canReceive)
        return refusal('This service cannot be moved from its current group.')
      const target = groupDirectory.find(({ id }) => id === targetId)
      if (!target) return refusal('Choose an existing destination group.')
      if (!target.canReceive) return refusal('Audit is read-only.')
      if (target.id === source.id) return refusal('Choose a different group.')

      history.apply('Move Ledger worker', [
        {
          type: 'update-node-data',
          id: node.id,
          data: { ...node.data, groupId: target.id }
        }
      ])
      draft = undefined
      refreshGroups()
      return {
        ok: true as const,
        message: `Ledger worker moved from ${source.label} to ${target.label}.`
      }
    },
    step(direction: 'undo' | 'redo') {
      if (draft) return refusal('Finish or cancel the move first.')
      const result = direction === 'undo' ? history.undo() : history.redo()
      if (!result.ok) return result
      refreshGroups()
      const group = groupDirectory.find(
        ({ id }) => id === store.getNode(serviceId)?.data?.groupId
      )
      return {
        ok: true as const,
        message: `${direction === 'undo' ? 'Move undone' : 'Move redone'}. Ledger worker is in ${group?.label}.`
      }
    },
    dispose: () => history.dispose()
  }
}

export function mountGroupMembershipEdit(host: HTMLElement) {
  const doc = host.ownerDocument
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text?: string
  ) => {
    const node = doc.createElement(tag)
    if (text !== undefined) node.textContent = text
    return node
  }
  const button = (text: string, type: 'button' | 'submit' = 'button') => {
    const node = make('button', text)
    node.type = type
    return node
  }

  const root = make('section')
  root.className = 'group-membership-edit'
  const list = make('ul')
  list.setAttribute('aria-label', 'Service groups')
  const move = button('Move Ledger worker')
  const form = make('form')
  form.className = 'group-membership-form'
  form.setAttribute('aria-label', 'Move Ledger worker')
  form.hidden = true
  const label = make('label', 'Destination group ')
  const select = make('select')
  const apply = button('Apply move', 'submit')
  const cancel = button('Cancel move')
  label.append(select)
  form.append(label, apply, cancel)
  const undo = button('Undo move')
  const redo = button('Redo move')
  const controls = make('div')
  controls.className = 'group-membership-history'
  controls.append(undo, redo)

  const status = make('p', 'Choose Move Ledger worker to change its group.')
  status.setAttribute('role', 'status')
  const figure = make('figure')
  const canvas = make('div')
  canvas.className = 'group-membership-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const caption = make('figcaption')
  figure.append(canvas, caption)
  root.append(list, form, controls, status, figure)
  host.append(root)

  const renderer = new CanvasGraphRenderer<Service>()
  const engine = createGraphEngine({
    renderer,
    graph: groupMembershipFixture(),
    theme: {
      backgroundColor: '#f8fafc',
      node: { fill: '#dbeafe', stroke: '#315577' },
      label: { fill: '#152e49' }
    }
  })
  renderer.addLayer(
    createGroupBackgroundLayer({
      snapshot: () => engine.viewSnapshot(),
      padding: 12
    })
  )
  engine.mount(canvas)
  const editor = createGroupMembershipEditor(engine)
  engine.fitToView({ padding: 34 })

  function renderGroups() {
    const platform = make('li', 'Platform')
    const children = make('ul')
    const node = (id: string | number) => engine.store.getNode(id)
    for (const group of editor.groups().slice(1)) {
      const entry = make('li')
      entry.dataset.groupId = group.id
      const readOnly =
        groupDirectory.find(({ id }) => id === group.id)?.canReceive === false
      const name = make('strong', group.label)
      if (readOnly) name.append(' (read-only)')
      entry.append(name)
      const members = make('ul')
      for (const id of group.nodeIds ?? []) {
        const member = make('li', node(id)?.label)
        member.dataset.serviceId = String(id)
        if (id === serviceId) member.append(' ', move)
        members.append(member)
      }
      entry.append(members)
      children.append(entry)
    }
    platform.append(children)
    list.replaceChildren(platform)
    const edge = engine.snapshot().edges.find(({ id }) => id === 'ledger-jobs')
    const service = node(serviceId)
    const group = groupDirectory.find(({ id }) => id === service?.data?.groupId)
    caption.textContent =
      edge && group
        ? `${node(edge.source)?.label} → ${node(edge.target)?.label}. Ledger worker is in ${group.label}.`
        : 'The Ledger worker relationship is unavailable.'
  }

  function renderControls() {
    const state = editor.historyState()
    undo.disabled = !form.hidden || !state.canUndo
    redo.disabled = !form.hidden || !state.canRedo
  }

  function close(message: string) {
    form.hidden = true
    move.disabled = false
    renderGroups()
    renderControls()
    status.textContent = message
    if (move.isConnected) move.focus()
    engine.setInteractionState({
      focusedNodeId: engine.store.getNode(serviceId) ? serviceId : null
    })
    engine.render()
  }

  move.addEventListener('click', () => {
    const current = editor.begin()
    if (!current) {
      editor.cancel()
      status.textContent = 'Ledger worker is unavailable.'
      return
    }
    const prompt = make('option', 'Choose a group')
    prompt.value = ''
    prompt.disabled = true
    select.replaceChildren(prompt)
    for (const { id, label, canReceive } of groupDirectory) {
      if (id === current) continue
      const option = make('option', canReceive ? label : `${label} (read-only)`)
      option.value = id
      option.disabled = !canReceive
      select.append(option)
    }
    select.value = ''
    apply.disabled = true
    form.hidden = false
    move.disabled = true
    renderControls()
    select.focus()
    status.textContent = 'Choose a destination, or cancel the move.'
  })
  select.addEventListener('change', () => {
    apply.disabled = select.value === ''
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const result = editor.apply(select.value)
    if (result.ok || !editor.hasDraft()) close(result.message)
    else status.textContent = result.message
  })
  cancel.addEventListener('click', () => {
    editor.cancel()
    close('Move cancelled.')
  })
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      cancel.click()
    }
  })
  undo.addEventListener('click', () => close(editor.step('undo').message))
  redo.addEventListener('click', () => close(editor.step('redo').message))

  renderGroups()
  renderControls()
  return () => {
    editor.dispose()
    engine.destroy()
    root.remove()
  }
}
