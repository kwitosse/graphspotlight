import { createGraphEngine } from '@graphspotlight/engine'
import { describe, expect, it } from 'vitest'
import {
  createGroupMembershipEditor,
  groupMembershipFixture
} from '../apps/storybook/src/recipes/group-membership-edit.js'

function fixture() {
  const engine = createGraphEngine({ graph: groupMembershipFixture() })
  const editor = createGroupMembershipEditor(engine)
  const worker = () => engine.store.getNode('ledger-worker')
  const groupMembers = (id: string) =>
    engine.viewSnapshot().groups?.find((group) => group.id === id)
      ?.sourceNodeKeys
  return {
    engine,
    editor,
    worker,
    groupMembers,
    dispose() {
      editor.dispose()
      engine.destroy()
    }
  }
}

describe('single-service group membership recipe', () => {
  it('updates one original record and projects the same change after undo and redo', () => {
    const { engine, editor, worker, groupMembers, dispose } = fixture()
    try {
      const first = engine.snapshot()
      const original = worker()!
      const originalEdge = engine.store.getEdge('ledger-jobs')
      expect(editor.begin()).toBe('billing')
      expect(editor.apply('reporting')).toMatchObject({ ok: true })
      expect(engine.snapshot().version).toBe(first.version + 1)
      expect(worker()).toEqual({ ...original, data: { groupId: 'reporting' } })
      expect(worker()!.position).toBe(original.position)
      expect(engine.store.getEdge('ledger-jobs')).toBe(originalEdge)
      expect(engine.snapshot().nodes.map((node) => node.id)).toEqual(
        first.nodes.map((node) => node.id)
      )
      expect(groupMembers('billing')).toEqual(['billing-api'])
      expect(groupMembers('reporting')).toEqual([
        'ledger-worker',
        'reporting-api'
      ])

      expect(editor.step('undo')).toMatchObject({ ok: true })
      expect(worker()).toEqual(original)
      expect(groupMembers('billing')).toEqual(['billing-api', 'ledger-worker'])
      expect(editor.historyState()).toMatchObject({
        canUndo: false,
        canRedo: true
      })
      expect(editor.step('redo')).toMatchObject({ ok: true })
      expect(worker()!.data?.groupId).toBe('reporting')
      expect(groupMembers('reporting')).toContain('ledger-worker')
      expect(engine.store.getEdge('ledger-jobs')).toBe(originalEdge)
      expect(editor.historyState()).toMatchObject({
        canUndo: true,
        canRedo: false
      })
    } finally {
      dispose()
    }
  })

  it('declines a missing, current, ancestor or forbidden group and drops a cancelled draft', () => {
    const { engine, editor, dispose } = fixture()
    try {
      const initial = engine.snapshot()
      expect(editor.apply('reporting')).toMatchObject({ ok: false })
      editor.begin()
      for (const target of ['missing', 'billing', 'platform', 'audit'])
        expect(editor.apply(target)).toMatchObject({ ok: false })
      editor.cancel()
      expect(editor.apply('reporting')).toMatchObject({ ok: false })
      expect(engine.snapshot()).toEqual(initial)
      expect(editor.historyState()).toMatchObject({
        canUndo: false,
        canRedo: false
      })
    } finally {
      dispose()
    }
  })

  it('refuses a stale service draft while accepting an unrelated change', () => {
    const { engine, editor, worker, dispose } = fixture()
    try {
      editor.begin()
      engine.store.applyBatch([
        { type: 'update-node-label', id: 'ledger-worker', label: 'Ledger v2' }
      ])
      expect(editor.apply('reporting')).toEqual({
        ok: false,
        message: 'Ledger worker changed. Reopen the move form.'
      })
      expect(worker()).toMatchObject({
        label: 'Ledger v2',
        data: { groupId: 'billing' }
      })
      expect(editor.historyState().canUndo).toBe(false)

      editor.begin()
      engine.store.applyBatch([
        { type: 'update-node-label', id: 'audit-log', label: 'Audit v2' }
      ])
      expect(editor.apply('reporting')).toMatchObject({ ok: true })
      expect(editor.step('undo')).toMatchObject({ ok: true })
      expect(engine.store.getNode('audit-log')?.label).toBe('Audit v2')
    } finally {
      dispose()
    }
  })
})
