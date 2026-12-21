// Keep the cast legible as a run grows from a few animals to six figures.
// A square can host several small rabbits, but only two full-length foxes.
export const limits = { rabbits: 56, foxes: 18 }
export const capacity = (key, n) => Math.min(n, key === 'rabbits' ? 3 : 2)

export function sampleCounts(cells, proportional) {
  const counts = {}
  for (const key of ['rabbits', 'foxes']) {
    const total = cells.reduce((sum, cell) => sum + cell[key], 0)
    const room = cells.reduce((sum, cell) => sum + capacity(key, cell[key]), 0)
    counts[key] = { total, max: Math.min(limits[key], room) }
  }
  const { rabbits: r, foxes: f } = counts
  const total = r.total + f.total
  const rounded = (n, species) => Math.min(species.max, Math.max(1, Math.round(n)))
  if (!proportional || !total) {
    // Compress each population separately to keep small groups easy to follow.
    return {
      rabbits: rounded(Math.sqrt(r.total) / 2, r),
      foxes: rounded(Math.sqrt(f.total) / 2, f),
    }
  }
  // At the uniform start a single scale of 128 gives 50 rabbits and one fox.
  // As the island empties, reduce group size so survivors remain visible.
  const group = Math.max(
    1,
    Math.sqrt((total * 128) / 51),
    total / limits.rabbits,
    r.max ? r.total / r.max : 0,
    f.max ? f.total / f.max : 0,
  )
  return { rabbits: rounded(r.total / group, r), foxes: rounded(f.total / group, f) }
}

export function destination(row, key, slots, random) {
  const moves = key === 'foxes' ? row.foxMoves : row.rabbitMoves
  const stayed = slots[row.index] ? row[key] : 0
  let roll = random() * moves.reduce((sum, m) => sum + (slots[m.to] ? m.count : 0), stayed)
  if ((roll -= stayed) < 0) return row.index
  for (const m of moves) if (slots[m.to] && (roll -= m.count) < 0) return m.to
  return -1
}

export function pickCell(cells, key, slots, random) {
  const weights = cells.map((cell, i) => {
    const n = cell[key]
    const taken = capacity(key, n) - slots[i]
    return slots[i] ? Math.sqrt(n) / (1 + 8 * taken) : 0
  })
  let roll = random() * weights.reduce((sum, w) => sum + w, 0)
  return weights.findIndex((w) => (roll -= w) < 0)
}
