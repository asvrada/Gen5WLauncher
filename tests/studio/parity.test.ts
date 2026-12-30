import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { blank } from '../../studio/backend/packs-layout.ts'
import { layout } from '../../studio/frontend/preview/layout.ts'
import { androidTelemetry } from '../../studio/frontend/preview/android.tsx'
import { sensors } from '../../studio/frontend/preview/telemetry.ts'
import type { LayoutNode } from '../../studio/shared/model.ts'

const theme = { ...blank(), referenceWidth: 900, referenceHeight: 600 }
function grid(children: LayoutNode[]) {
  const root = { id: 'grid', layout: 'grid', columns: 3, rows: 3, gapPx: 0, children }
  return layout({ ...theme, root }, {}, () => true, '')
    .slice(1)
    .map(({ x, y, w, h }) => [x, y, w, h])
}

test('a wrapped grid span skips cells under a taller sibling', () => {
  assert.deepEqual(grid([{ id: 'a', rowSpan: 2 }, { id: 'b' }, { id: 'c', colSpan: 2 }]), [
    [0, 0, 300, 400],
    [300, 0, 300, 200],
    [300, 200, 600, 200],
  ])
})

test('grid alignment uses fixed child dimensions inside the cell margins', () => {
  assert.deepEqual(
    grid([
      { id: 'a', width: 100, height: 100, horizontalAlign: 'right', verticalAlign: 'bottom' },
      {
        id: 'b',
        width: 100,
        height: 100,
        horizontalAlign: 'center',
        verticalAlign: 'center',
        marginPx: [12, 8, 4, 2],
      },
    ]),
    [
      [200, 100, 100, 100],
      [404, 53, 100, 100],
    ],
  )
})

test('battery conditioning uses its three states in text, gauges and visibility', () => {
  for (const value of ['0', '1', '2']) {
    const sim = sensors(theme.tokens, { 'hv.conditioning': value })
    const n = { id: 'label', telemetryKey: 'hv.conditioning', visibleWhen: "hv.conditioning == 'ON'" }
    assert.equal(sim.format(n, '{value}'), value === '2' ? 'ON' : 'OFF')
    assert.equal(sim.gauge(n).fraction, Number(value) / 2)
    assert.equal(sim.isVisible(n), value === '2')
  }
})

test('climate states remain text regardless of temperature unit', () => {
  for (const tempUnit of ['C', 'F'])
    for (const key of ['climate.driver_temp', 'climate.passenger_temp']) {
      for (const input of ['hi', 'LO', 'off', '--']) {
        const sim = sensors({ ...theme.tokens, tempUnit }, { [key]: input })
        assert.equal(sim.read(key, '°F').display, input.toUpperCase())
        assert.equal(sim.gauge({ id: 'g', telemetryKey: key }).fraction, 0)
      }
    }
})

test('map status follows the current page and the accepted feed', () => {
  const root = {
    id: 'pager',
    layout: 'pager',
    children: [
      { id: 'car', layout: 'freeform', children: [{ id: 'map', kind: 'live_map', mapSource: 'car' }] },
      { id: 'other', layout: 'freeform', children: [] },
    ],
  }
  for (const [feed, page, expected] of [
    ['phone', 0, 'none'],
    ['none', 0, 'none'],
    ['car', 0, 'car'],
    ['car', 1, 'none'],
  ] as const) {
    const sim = sensors(theme.tokens, { 'map.source': feed }, root, { pager: page })
    assert.equal(sim.read('map.source').display, expected)
    assert.equal(sim.isVisible({ id: 'fallback', visibleWhen: '!map.active' }), expected === 'none')
    const mirrored = androidTelemetry(sim)
    assert.equal(mirrored['map.active'], expected === 'none' ? '0' : '1')
    assert.equal(mirrored['map.source'], expected)
  }
})

test('simulated labels share their units and state names with visibility and gauges', () => {
  const sim = sensors(theme.tokens, { 'engine.rpm': '4000', 'climate.auto_level': '2' })
  assert.equal(sim.format({ id: 'text' }, '{engine.rpm} • {climate.auto_level}'), '4000 rpm • MED')
  assert.equal(sim.gauge({ id: 'rpm', telemetryKey: 'engine.rpm' }).fraction, 0.5)
  assert.equal(sim.isVisible({ id: 'med', visibleWhen: 'climate.auto_level == MED' }), true)
  assert.equal(sim.read('energy.care_kw', 'custom').display, '0 custom')
})

test('rear seat ventilation shares the front seat label and gauge scale', () => {
  for (const telemetryKey of ['seat_vent.rear_left', 'seat_vent.rear_right']) {
    const sim = sensors(theme.tokens, { [telemetryKey]: '3' })
    assert.equal(sim.read(telemetryKey).display, 'HIGH')
    assert.equal(sim.gauge({ id: 'seat', telemetryKey }).fraction, 1)
  }
})
