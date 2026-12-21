import test from 'node:test'
import assert from 'node:assert/strict'
import { createLighting, phaseName } from '../src/lighting.js'

test('the cycle opens in daylight, passes through dusk and dawn, then loops without a cut', () => {
  const lighting = createLighting()
  const labels = []
  let previous
  for (let i = 0; i <= 480; i++) {
    const light = lighting.update('auto', i / 480, 1 / 60)
    const label = phaseName(light)
    if (labels.at(-1) !== label) labels.push(label)
    assert.ok(Math.abs(light.direction.length() - 1) < 1e-6)
    assert.ok(light.direction.y > 0)
    assert.ok(light.daylight >= 0 && light.daylight <= 1)
    if (previous) {
      assert.ok(previous.direction.distanceTo(light.direction) < 0.04)
      assert.ok(Math.abs(previous.daylight - light.daylight) < 0.04)
    }
    previous = { direction: light.direction.clone(), daylight: light.daylight }
  }
  assert.deepEqual(labels, ['Daylight', 'Sunset', 'Night', 'Dawn', 'Daylight'])
  assert.deepEqual(lighting.update('auto', 1, 0), createLighting().reset())
})

test('pausing freezes the sky and manual mode changes crossfade on wall time', () => {
  const lighting = createLighting()
  const angle = lighting.update('auto', 0.266, 0).direction.clone()
  assert.ok(lighting.update('auto', 0.266, 1).direction.equals(angle))
  const initial = lighting.update('night', 0.266, 0)
  assert.ok(initial.direction.equals(angle))
  const mid = lighting.update('night', 0.266, 0.55).daylight
  assert.ok(mid > 0 && mid < 0.32)
  assert.equal(lighting.update('night', 0.266, 0.55).daylight, 0)
  assert.equal(lighting.update('night', 0.92, 1).daylight, 0)
  assert.equal(lighting.update('day', 0.5, 1.1).daylight, 1)
  assert.equal(lighting.update('auto', 0.51, 1.1).daylight, 0)
  assert.equal(lighting.reset().daylight, 1)
})

test('blending is independent of frame rate, including when switching mid-transition', () => {
  const slow = createLighting()
  const fast = createLighting()
  for (let i = 0; i < 30; i++) fast.update('night', 0, 1 / 60)
  assert.ok(
    Math.abs(fast.update('night', 0, 0).daylight - slow.update('night', 0, 0.5).daylight) < 1e-10,
  )
  const value = fast.update('night', 0, 0).daylight
  assert.equal(fast.update('day', 0, 0).daylight, value)
})
