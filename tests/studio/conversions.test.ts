import test from 'node:test'
import assert from 'node:assert/strict'
import { buildNode, copyNode, separateWidget } from '../../studio/frontend/tree.ts'
import { pageTarget } from '../../studio/frontend/preview/layout.ts'

test('Break apart preserves the action and leaves unsupported widgets intact', () => {
  for (const kind of ['clock', 'live_map', 'progress_bar', 'freeform']) {
    const node = buildNode(kind)
    assert.equal(separateWidget(node), node)
  }
  for (const kind of ['tile', 'ev_hero', 'action_pill', 'soc_ring', 'telemetry_gauge']) {
    const node = buildNode(kind)
    const panel = separateWidget(node)
    assert.equal(panel.type, 'panel')
    assert.equal(panel.action, undefined)
    node.action = { type: 'goto_page', cmd: 'home' }
    assert.deepEqual(separateWidget(node).action, node.action)
  }
})

test('duplicate remaps page IDs inside the copy and preserves independent commands', () => {
  const pager = buildNode('pager')
  const [home, other] = pager.children!
  const commands = [other.id, 'external', '1', 'next', 'prev']
  home.children = commands.map((cmd) => ({ ...buildNode('tile'), action: { type: 'goto_page', cmd } }))
  home.children.push({ ...buildNode('tile'), action: { type: 'preset', cmd: other.id } })
  const copy = copyNode(pager)
  const [jump, ...rest] = copy.children![0].children!.map((n) => n.action!.cmd!)
  assert.deepEqual(pageTarget([pager, copy], {}, jump), [copy.id, 1])
  assert.deepEqual(rest, ['external', '1', 'next', 'prev', other.id])
  assert.equal(home.children[0].action!.cmd, other.id)
})
