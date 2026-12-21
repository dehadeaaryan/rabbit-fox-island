import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, simulateRange, finishDay, step } from '../src/ecosystem.js'

const sum = (entries, field) => entries.reduce((total, entry) => total + entry[field], 0)

test('the three starting configurations match the assignment', () => {
  const [one, two, three] = [1, 2, 3].map((s) => createWorld(s).cells)
  assert.equal(one.length, 64)
  assert.ok(one.every((c) => c.rabbits === 100 && c.foxes === 2 && c.vegetation === 1))
  assert.deepEqual(two[0], { rabbits: 10, foxes: 20, vegetation: 0.3 })
  assert.deepEqual(two[63], { rabbits: 800, foxes: 0, vegetation: 0.3 })
  assert.ok(two.slice(1, -1).every((c) => c.rabbits === 10 && !c.foxes && c.vegetation === 0.3))
  assert.ok(three.every((c) => c.rabbits === 2 && !c.foxes && c.vegetation === 0.5))
  assert.throws(() => createWorld(4), RangeError)
})

function sourceOn(day, rabbits, foxes, vegetation) {
  const world = createWorld()
  world.day = day - 1
  world.cells[0] = { rabbits, foxes, vegetation }
  return simulateRange(world, 0, 1).rows[0]
}

test('births follow a continuous calendar and use starting pairs and food', () => {
  assert.equal(sourceOn(62, 3, 0, 1).rabbitBirths, 0)
  assert.equal(sourceOn(63, 3, 0, 0.8).rabbitBirths, 9)
  assert.equal(sourceOn(126, 201, 0, 0.5).rabbitBirths, 500)
  assert.equal(sourceOn(63, 5010, 0, 0.1).rabbitBirths, 5010)
  assert.equal(sourceOn(179, 40, 2, 1).foxBirths, 0)
  assert.equal(sourceOn(180, 40, 3, 1).foxBirths, 5)
  assert.equal(sourceOn(360, 2, 100, 1).foxBirths, 50)
  assert.equal(sourceOn(360, 2, 101, 1).foxBirths, 0)
})

test('vegetation uses starting rabbit counts once and remains within bounds', () => {
  assert.equal(sourceOn(1, 0, 0, 0.95).vegetation, 1)
  assert.equal(sourceOn(1, 800, 0, 0.3).vegetation, 0.1)
  assert.equal(sourceOn(63, 100, 10, 0.5).vegetation, 1.1 * 0.5 - 0.1)
})

test('dense vegetation reduces hunting and hunger increases mortality', () => {
  const open = sourceOn(1, 7000, 7000, 0.59)
  const sheltered = sourceOn(1, 7000, 7000, 0.6)
  const hungry = sourceOn(1, 0, 7000, 0.5)
  assert.ok(Math.abs(open.eaten - 4000) < 200)
  assert.ok(Math.abs(sheltered.eaten - 2000) < 200)
  assert.equal(hungry.eaten, 0)
  assert.ok(Math.abs(hungry.foxDeaths - 700) < 120)
  assert.ok(open.foxDeaths < 30)
  assert.ok(sourceOn(1, 50000, 0, 0.1).rabbitDeaths > sourceOn(1, 50000, 0, 0.5).rabbitDeaths)
})

test('migration stays on land and conserves both populations after local events', () => {
  const distance = (i, j) => Math.max(Math.abs((i % 8) - (j % 8)), Math.abs((i >> 3) - (j >> 3)))
  let world = createWorld(1)
  for (let day = 1; day <= 190; day++) {
    const part = simulateRange(world)
    const next = finishDay(world, [part])
    assert.equal(next.day, day)
    for (const row of part.rows) {
      const cell = world.cells[row.index]
      const moves = sum(row.rabbitMoves, 'count')
      const survivors = cell.rabbits - row.eaten - row.rabbitDeaths + row.rabbitBirths
      assert.ok(Math.abs(moves - survivors / 5) < 1)
      assert.equal(row.rabbits + moves, survivors)
      assert.equal(
        row.foxes + sum(row.foxMoves, 'count'),
        cell.foxes - row.foxDeaths + row.foxBirths,
      )
      for (const move of row.rabbitMoves) assert.equal(distance(row.index, move.to), 1)
      for (const move of row.foxMoves)
        assert.ok(move.to !== row.index && distance(row.index, move.to) <= 2)
    }
    assert.equal(
      sum(next.cells, 'rabbits'),
      sum(world.cells, 'rabbits') +
        sum(part.rows, 'rabbitBirths') -
        sum(part.rows, 'eaten') -
        sum(part.rows, 'rabbitDeaths'),
    )
    assert.equal(
      sum(next.cells, 'foxes'),
      sum(world.cells, 'foxes') + sum(part.rows, 'foxBirths') - sum(part.rows, 'foxDeaths'),
    )
    world = next
  }
})

test('results are repeatable and independent of partitioning or worker completion order', () => {
  let serial = createWorld(2, 1234)
  let parallel = createWorld(2, 1234)
  assert.notDeepEqual(step(serial).cells, step(createWorld(2, 9876)).cells)
  for (let i = 0; i < 200; i++) {
    const before = structuredClone(parallel)
    const parts = [
      [60, 64],
      [13, 60],
      [0, 13],
    ].map(([start, end]) => simulateRange(parallel, start, end))
    serial = step(serial)
    const next = finishDay(parallel, structuredClone(parts))
    assert.deepEqual(parallel, before)
    assert.deepEqual(next, serial)
    parallel = next
  }
  const half = simulateRange(parallel, 0, 32)
  assert.throws(() => finishDay(parallel, [half]), /Missing/)
  assert.throws(() => finishDay(parallel, [half, half]), /Duplicate/)
})

test('an island without foxes stays fox-free across multiple breeding cycles', () => {
  let world = createWorld(3)
  for (let i = 0; i < 720; i++) {
    world = step(world)
    assert.ok(
      world.cells.every((c) => c.foxes === 0 && c.rabbits >= 0 && Number.isSafeInteger(c.rabbits)),
    )
  }
})
