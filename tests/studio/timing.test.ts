import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { blank } from '../../studio/backend/packs-layout.ts'
import { linkedFps, nodeFps } from '../../studio/frontend/preview/animation.ts'
import { clockLines } from '../../studio/frontend/preview/clock.ts'
import { sensors } from '../../studio/frontend/preview/telemetry.ts'

const now = new Date(2026, 0, 9, 15, 4, 5, 678)
const clock = { id: 'clock', kind: 'clock' }

test('default clock includes the uppercase date unless hidden, invalid patterns stay single-line', () => {
  assert.deepEqual(clockLines(clock, now), { time: '3:04 PM', date: 'FRI, JAN 9' })
  assert.deepEqual(clockLines({ ...clock, showDate: false }, now), { time: '3:04 PM', date: '' })
  for (const clockFormat of ['bad qqq pattern', "MMM 'unfinished"]) {
    assert.deepEqual(clockLines({ ...clock, clockFormat }, now), { time: '3:04 PM', date: '' })
  }
})

test('custom clocks render Java date fields, quoted literals and optional uppercase on a single line', () => {
  const custom = (clockFormat: string, clockUppercase = false) =>
    clockLines({ ...clock, clockFormat, clockUppercase }, now)
  assert.deepEqual(custom('MMM, dd, yyyy, hh:mm a'), { time: 'Jan, 09, 2026, 03:04 PM', date: '' })
  assert.equal(custom("EEEE, MMMM d 'at' HH:mm:ss.SSS", true).time, 'FRIDAY, JANUARY 9 AT 15:04:05.678')
  assert.equal(custom("EEE yy/M/d H:m '' 'o''clock'").time, "Fri 26/1/9 15:4 ' o'clock")
  assert.equal(clockLines({ ...clock, clockFormat: 'H h K k a' }, new Date(2026, 0, 1)).time, '0 12 0 24 AM')
})

const tokens = blank().tokens
const speed = { animSpeedKey: 'speed_mph', animSpeedRange: [0, 88], animMaxFps: 24 }
test('frame rates interpolate in the requested speed unit and clamp or pause at the limits', () => {
  const mph = (speed_mph: string) => sensors(tokens, { speed_mph })
  assert.equal(linkedFps(speed, mph('44')), 12)
  assert.equal(linkedFps(speed, mph('0.1')), 0)
  assert.equal(linkedFps({ ...speed, animMaxFps: 35 }, mph('120')), 30)
  assert.equal(linkedFps({ ...speed, animMinFps: 10, animMaxFps: 5 }, mph('44')), 10)
  const converted = linkedFps(speed, sensors(tokens, { speed: '70.811136 km/h' }))!
  assert.ok(Math.abs(converted - 12) < 0.0001)
  assert.equal(linkedFps(speed, sensors(tokens, { speed: '44 mph' })), 12)
  assert.equal(linkedFps({ ...speed, animSpeedKey: 'car.speed' }, sensors(tokens, { 'car.speed': '44' })), 12)
})

test('frame rates follow style, node then animation and fall back to static FPS for incomplete ranges', () => {
  const sim = sensors(tokens, { 'engine.rpm': '1500 rpm', speed_mph: '44' })
  const node = { id: 'card', animation: speed, style: { bgAnimFps: 16 } }
  assert.equal(nodeFps(node, sim), 12)
  const byRpm = { ...node, animSpeedKey: 'engine.rpm', animSpeedRange: [0, 3000] }
  assert.equal(nodeFps(byRpm, sim), 15)
  assert.equal(nodeFps({ ...byRpm, style: { ...speed, animMinFps: 4 } }, sim), 14)
  assert.equal(nodeFps({ ...byRpm, animSpeedRange: [10, 10] }, sim), 16)
  assert.equal(nodeFps({ ...byRpm, animSpeedKey: 'missing', animMinFps: 3 }, sim), 3)
})
