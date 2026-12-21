import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, finishDay, simulateRange, step } from '../src/ecosystem.js'
import { sampleCounts, destination } from '../src/sampling.js'
import { makeWildlife } from '../src/wildlife.js'

const visible = (cast, name) => cast.group.children.filter((a) => a.visible && a.name === name)
const count = (cast) => ({
  rabbits: visible(cast, 'rabbit').length,
  foxes: visible(cast, 'fox').length,
})
function tick(cast, seconds) {
  for (let n = 0; n < Math.round(30 * seconds); n++) cast.update(1 / 30)
}

test('the default view uses a common population ratio and responds to decline and breeding', () => {
  let world = createWorld()
  assert.deepEqual(sampleCounts(world.cells, true), { rabbits: 50, foxes: 1 })
  assert.deepEqual(sampleCounts(world.cells, false), { rabbits: 40, foxes: 6 })
  for (let i = 0; i < 60; i++) world = step(world)
  const before = sampleCounts(world.cells, true)
  assert.ok(before.rabbits < 40)
  assert.equal(before.foxes, 1)
  for (let i = 0; i < 3; i++) world = step(world)
  const after = sampleCounts(world.cells, true)
  assert.ok(after.rabbits > before.rabbits)
  assert.equal(after.foxes, 1)
})

test('sampling respects crowded corners, rare species and extinction', () => {
  const cells = [
    { rabbits: 1, foxes: 800 },
    { rabbits: 0, foxes: 0 },
  ]
  for (const proportional of [false, true]) {
    assert.deepEqual(sampleCounts(cells, proportional), { rabbits: 1, foxes: 2 })
    assert.deepEqual(sampleCounts(cells.slice(1), proportional), { rabbits: 0, foxes: 0 })
    assert.equal(sampleCounts(createWorld(3).cells, proportional).foxes, 0)
  }
})

test('sampled destinations are restricted to recorded flows with space', () => {
  const row = { index: 0, rabbits: 8, rabbitMoves: [{ to: 1, count: 2 }] }
  assert.equal(
    destination(row, 'rabbits', [1, 1], () => 0.79),
    0,
  )
  assert.equal(
    destination(row, 'rabbits', [1, 1], () => 0.81),
    1,
  )
  assert.equal(
    destination(row, 'rabbits', [0, 1], () => 0),
    1,
  )
  assert.equal(
    destination(row, 'rabbits', [0, 0], () => 0),
    -1,
  )
})

test('changing scales preserves the model and never causes a death', () => {
  const cast = makeWildlife()
  const world = createWorld()
  const copy = structuredClone(world)
  cast.sync(world, null, sampleCounts(world.cells, true))
  tick(cast, 0.1)
  assert.deepEqual(count(cast), { rabbits: 50, foxes: 1 })
  for (const mode of [false, true]) {
    const sample = sampleCounts(world.cells, mode)
    cast.sync(world, null, sample, false)
    tick(cast, 1)
    assert.deepEqual(count(cast), sample)
    assert.equal(cast.group.children.find((o) => o.isInstancedMesh).count, 0)
  }
  assert.deepEqual(world, copy)
})

function lastAnimal(key) {
  const world = createWorld()
  for (const c of world.cells) c.rabbits = c.foxes = 0
  world.cells[36][key] = 1
  return world
}

test('the last animal falls, freezes on pause, fades, then resets cleanly for either species', () => {
  for (const [key, kind] of [
    ['rabbits', 'rabbit'],
    ['foxes', 'fox'],
  ]) {
    const cast = makeWildlife()
    const world = lastAnimal(key)
    const next = lastAnimal(key)
    next.cells[36][key] = 0
    const rows = simulateRange(next).rows
    rows[36][kind + 'Deaths'] = 1
    cast.sync(world, null, sampleCounts(world.cells, true))
    tick(cast, 0.1)
    const animal = visible(cast, kind)[0]
    const base = animal.getObjectByName('base')
    cast.sync(next, rows, sampleCounts(next.cells, true))
    tick(cast, 1.2)
    assert.ok(Math.abs(base.rotation.x) > 1.4)
    const frozen = base.rotation.x
    cast.update(0)
    assert.equal(base.rotation.x, frozen)
    tick(cast, 0.3)
    assert.ok(animal.children[0].material.opacity < 1)
    tick(cast, 1.2)
    assert.deepEqual(count(cast), { rabbits: 0, foxes: 0 })
    assert.ok(!cast.group.children.some((o) => o.visible))
    cast.sync(world, null, sampleCounts(world.cells, true))
    cast.update(0)
    assert.equal(base.rotation.x, 0)
    assert.equal(animal.children[0].material.opacity, 1)
  }
})

test('migration alone keeps a survivor upright and moves it to the destination', () => {
  const cast = makeWildlife()
  const world = lastAnimal('foxes')
  const part = simulateRange(world)
  const row = part.rows[36]
  row.foxes = row.foxDeaths = 0
  row.foxMoves = [{ to: 37, count: 1 }]
  const next = finishDay(world, [part])
  cast.sync(world, null, sampleCounts(world.cells, true))
  cast.sync(next, part.rows, sampleCounts(next.cells, true))
  tick(cast, 1.2)
  const animal = visible(cast, 'fox')[0]
  assert.equal(animal.getObjectByName('base').rotation.x, 0)
  cast.settle()
  assert.ok(animal.position.x >= 2 && animal.position.x < 4)
})

test('new litters enter at a smaller size and grow, without modifying the simulation', () => {
  let world = createWorld(3)
  for (let i = 0; i < 62; i++) world = step(world)
  const part = simulateRange(world)
  const next = finishDay(world, [part])
  const original = structuredClone(part)
  const cast = makeWildlife()
  cast.sync(world, null, sampleCounts(world.cells, true))
  tick(cast, 0.2)
  const adults = visible(cast, 'rabbit')
  const sample = sampleCounts(next.cells, true)
  cast.sync(next, part.rows, sample)
  tick(cast, 1.3)
  const young = visible(cast, 'rabbit').filter((a) => !adults.includes(a))
  assert.ok(young.some((a) => a.scale.x < 0.75))
  tick(cast, 5)
  assert.deepEqual(count(cast), sample)
  assert.ok(young.every((a) => a.scale.x > 0.9))
  assert.deepEqual(part, original)
})

for (const density of [100, 500]) {
  test(`a catch keeps the sample size stable at ${density} rabbits per square`, () => {
    const cast = makeWildlife()
    const world = createWorld()
    for (const c of world.cells) c.rabbits = density
    const part = simulateRange(world)
    const next = finishDay(world, [part])
    const sample = sampleCounts(world.cells, true)
    assert.equal(sample.rabbits, density === 100 ? 50 : 56)
    assert.deepEqual(sample, sampleCounts(next.cells, true))
    assert.ok(part.rows.some((row) => row.eaten > 0))
    cast.sync(world, null, sample)
    tick(cast, 8)
    cast.sync(next, part.rows, sample)
    let sawFall = false
    for (let i = 0; i < 120; i++) {
      cast.update(1 / 30)
      const rabbits = visible(cast, 'rabbit')
      assert.ok(rabbits.length <= sample.rabbits)
      if (rabbits.some((a) => Math.abs(a.getObjectByName('base').rotation.x) > 1)) sawFall = true
    }
    assert.ok(sawFall)
    assert.deepEqual(count(cast), sample)
  })
}
