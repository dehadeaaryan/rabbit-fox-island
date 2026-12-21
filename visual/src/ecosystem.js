// Rabbit-Fox Island, Project A. One step is a day, one month is 30 days.
const SIDE = 8
const SIZE = SIDE * SIDE
const MONTH = 30

// Tables 1 and 2. The first column here starts at one breeding pair.
const RABBIT_LITTERS = [
  [3, 3, 2, 2],
  [4, 4, 3, 3],
  [6, 5, 4, 4],
  [9, 8, 7, 5],
]
const FOX_LITTERS = [
  [2, 2, 1, 0],
  [3, 3, 2, 1],
  [4, 3, 3, 2],
  [5, 4, 3, 3],
]

function band(value, low, mid, high) {
  return value < low ? 0 : value < mid ? 1 : value < high ? 2 : 3
}

export function createWorld(scenario = 1, seed = 42) {
  scenario = Number(scenario)
  if (![1, 2, 3].includes(scenario)) throw new RangeError('Choose scenario 1, 2 or 3')
  const cells = Array.from({ length: SIZE }, (_, i) => {
    if (scenario === 1) return { rabbits: 100, foxes: 2, vegetation: 1 }
    if (scenario === 2)
      return {
        rabbits: i === SIZE - 1 ? 800 : 10,
        foxes: i === 0 ? 20 : 0,
        vegetation: 0.3,
      }
    return { rabbits: 2, foxes: 0, vegetation: 0.5 }
  })
  return { day: 0, scenario, seed: seed >>> 0, cells }
}

// Independent Mulberry32 streams by source and day keep the same seed
// reproducible across both the serial path and any worker layout.
function randomStream(seed, day, index) {
  let state = (seed + Math.imul(day * SIZE + index, 0x9e3779b9)) | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Count independent Bernoulli outcomes. For rare events in large populations
// draw the geometric gap to each success, avoiding a loop over every animal.
function binomial(n, probability, random) {
  let count = 0
  if (n < 32 || probability > 0.1) {
    for (let i = 0; i < n; i++) if (random() < probability) count++
  } else {
    const logMiss = Math.log1p(-probability)
    while (n > 0) {
      n -= 1 + Math.floor(Math.log1p(-random()) / logMiss)
      if (n >= 0) count++
    }
  }
  return count
}

// Adjoining cells include diagonals. An edge is still land, so only
// destinations beyond the shore are excluded. A fox can also stay put.
function neighborhoods(radius, allowStay) {
  return Array.from({ length: SIZE }, (_, i) => {
    const x = i % SIDE,
      y = Math.floor(i / SIDE)
    const choices = []
    for (let row = Math.max(0, y - radius); row <= Math.min(SIDE - 1, y + radius); row++) {
      for (let col = Math.max(0, x - radius); col <= Math.min(SIDE - 1, x + radius); col++) {
        const to = row * SIDE + col
        if (allowStay || i !== to) choices.push(to)
      }
    }
    return choices
  })
}
const rabbitRange = neighborhoods(1, false)
const foxRange = neighborhoods(2, true)

function distribute(source, choices, n, random) {
  const moves = []
  if (!n) return { moves, stayed: 0 }
  const counts = Array(choices.length).fill(0)
  for (let k = 0; k < n; k++) counts[Math.floor(random() * choices.length)]++
  let stayed = 0
  for (let k = 0; k < counts.length; k++) {
    if (!counts[k]) continue
    if (choices[k] === source) stayed = counts[k]
    else moves.push({ to: choices[k], count: counts[k] })
  }
  return { moves, stayed }
}

function simulateCell(world, index) {
  const day = world.day + 1
  const random = randomStream(world.seed, day, index)
  const { rabbits, foxes, vegetation } = world.cells[index]

  const rabbitBirths =
    day % 63 === 0
      ? Math.floor(rabbits / 2) *
        RABBIT_LITTERS[band(vegetation, 0.2, 0.5, 0.8)][band(rabbits, 201, 701, 5001)]
      : 0
  const foxBirths =
    day % (6 * MONTH) === 0
      ? Math.floor(foxes / 2) * FOX_LITTERS[band(rabbits, 3, 10, 40)][band(foxes, 11, 51, 101)]
      : 0

  // Apply feeding and mortality to the starting population. Newborns join
  // the survivors for migration and start eating the following day.
  const easyHunt = vegetation < 0.6 && rabbits >= (4 * foxes) / 7
  const eaten = rabbits ? Math.min(rabbits, binomial(foxes, easyHunt ? 4 / 7 : 2 / 7, random)) : 0
  const hungry = rabbits < (2 * foxes) / 7 ? foxes - eaten : 0
  const starved = binomial(hungry, 0.1, random)
  const foxDeaths = starved + binomial(foxes - starved, 1 / (4 * 12 * MONTH), random)
  // Table 3 leaves 0.30-0.35 open. Use 12 months until the specified
  // recovery threshold of 0.35. Lifespans set the mean daily survival time.
  const lifespan = [3, 6, 12, 18][band(vegetation, 0.15, 0.25, 0.35)] * MONTH
  const rabbitDeaths = binomial(rabbits - eaten, 1 / lifespan, random)

  const surviving = rabbits - eaten - rabbitDeaths + rabbitBirths
  // Stochastic rounding keeps 20% emigration unbiased for small groups.
  const departing = Math.floor(surviving / 5 + random())
  const rabbitFlow = distribute(index, rabbitRange[index], departing, random)
  const foxFlow = distribute(index, foxRange[index], foxes - foxDeaths + foxBirths, random)

  return {
    index,
    rabbits: surviving - departing,
    foxes: foxFlow.stayed,
    vegetation: Math.max(0.1, Math.min(1, vegetation * 1.1 - 0.001 * rabbits)),
    rabbitMoves: rabbitFlow.moves,
    foxMoves: foxFlow.moves,
    rabbitBirths,
    foxBirths,
    rabbitDeaths,
    foxDeaths,
    eaten,
  }
}

// Each worker reads an identical snapshot and returns only its own sources.
export function simulateRange(world, start = 0, end = SIZE) {
  const rows = []
  for (let i = start; i < end; i++) rows.push(simulateCell(world, i))
  return { start, rows }
}

// Commit every move once. An arrival cannot migrate again on the same day.
export function finishDay(world, parts) {
  const cells = Array.from({ length: SIZE }, () => ({ rabbits: 0, foxes: 0, vegetation: 0 }))
  let sources = 0
  for (const { rows } of parts) {
    for (const row of rows) {
      const cell = cells[row.index]
      if (cell.vegetation) throw new Error('Duplicate source for migration')
      sources++
      cell.rabbits += row.rabbits
      cell.foxes += row.foxes
      cell.vegetation = row.vegetation
      for (const { to, count } of row.rabbitMoves) cells[to].rabbits += count
      for (const { to, count } of row.foxMoves) cells[to].foxes += count
    }
  }
  if (sources !== SIZE) throw new Error('Missing source for migration')
  return { ...world, day: world.day + 1, cells }
}

export function step(world) {
  return finishDay(world, [simulateRange(world)])
}
