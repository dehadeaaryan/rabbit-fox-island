import * as THREE from 'three'
import { makeAnimal } from './animals.js'
import { height, trees } from './terrain.js'

const clamp = THREE.MathUtils.clamp
const damp = THREE.MathUtils.damp
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const inside = (n) => clamp(n, -7.42, 7.42)
const centerX = (i) => 2 * (i % 8) - 7
const centerZ = (i) => 2 * Math.floor(i / 8) - 7

// Each visible animal represents a group. Only the ecological model changes
// populations. Grazing, steering and short chases illustrate those counts.
export function makeWildlife() {
  const group = new THREE.Group()
  const animals = []
  let seed = 0
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const shadow = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
  const shade = new THREE.MeshBasicMaterial({
    color: 0x302312,
    opacity: 0.21,
    transparent: true,
    depthWrite: false,
  })
  for (const kind of ['rabbit', 'fox']) {
    const fox = kind === 'fox'
    for (let i = 0; i < (fox ? 7 : 24); i++) {
      const { root, animate } = makeAnimal(kind, i)
      const contact = new THREE.Mesh(shadow, shade)
      group.add(root, contact)
      animals.push({
        fox,
        root,
        animate,
        contact,
        size: (fox ? 1.18 : 1.05) * (0.95 + (0.11 * (i % 3)) / 2),
      })
    }
  }

  function wander(a) {
    a.tx = inside(centerX(a.cell) + (random() - 0.5) * 1.65)
    a.tz = inside(centerZ(a.cell) + (random() - 0.5) * 1.65)
    a.rest = 0
    a.timer = 1.8 + random() * 3.2
  }

  function sync(world, rows) {
    const reset = !rows
    if (reset) {
      seed = world.seed
      for (const a of animals) {
        Object.assign(a, {
          cell: -1,
          fade: 0,
          pace: 0,
          graze: 0,
          chase: 0,
          time: random() * 15,
          angle: (random() - 0.5) * 6.28,
          x: 0,
          z: 0,
          rest: 0,
          timer: 0,
          prey: null,
        })
      }
    }
    for (const fox of [false, true]) {
      const key = fox ? 'foxes' : 'rabbits'
      const population = world.cells.map((c) => c[key])
      const total = population.reduce((sum, n) => sum + n, 0)
      const count = Math.min(fox ? 7 : 24, Math.ceil(Math.sqrt(total) * (fox ? 0.62 : 1.35)))
      // Avoid piling all the models onto one square in the corners scenario.
      const slots = population.map((n) => Math.min(n, fox ? 2 : 3))
      const pool = animals.filter((a) => a.fox === fox)
      if (rows) {
        for (const a of pool) {
          if (a.cell < 0) continue
          const source = rows[a.cell]
          const flow = fox ? source.foxMoves : source.rabbitMoves
          const options = flow.filter((m) => slots[m.to] > 0)
          // Retain a representative locally when the sampled animal stays put.
          const weight = slots[a.cell] ? source[key] : 0
          let roll = random() * (weight + options.reduce((s, m) => s + m.count, 0))
          let to = roll < weight ? a.cell : -1
          if (to === -1) {
            roll -= weight
            for (const m of options) {
              if ((roll -= m.count) < 0) {
                to = m.to
                break
              }
            }
          }
          if (to !== a.cell) {
            a.cell = to
            if (to >= 0) wander(a)
          }
          if (a.cell >= 0) slots[a.cell]--
        }
      }
      let current = pool.filter((a) => a.cell >= 0).length
      for (const a of pool) {
        if (current > count && a.cell >= 0) {
          a.cell = -1
          current--
          continue
        }
        if (current >= count || a.cell >= 0) continue
        const weights = population.map((n, i) =>
          !slots[i] ? 0 : Math.sqrt(n) / (1 + 8 * (Math.min(n, fox ? 2 : 3) - slots[i])),
        )
        let roll = random() * weights.reduce((s, n) => s + n, 0)
        const index = weights.findIndex((w) => (roll -= w) < 0)
        if (index === -1) break
        a.cell = index
        slots[index]--
        current++
        wander(a)
        if (reset || a.fade < 0.05) {
          a.x = a.tx
          a.z = a.tz
          a.fade = reset ? 1 : 0.01
          a.timer = random() * 2.3
          a.rest = a.timer
        }
      }
    }
    for (const a of animals) {
      if (!a.fox || a.cell < 0) continue
      const nearby = animals.filter((b) => !b.fox && b.cell >= 0 && dist(a, b) < 3.8)
      if (nearby.length && (reset || rows[a.cell].eaten > 0 || random() < 0.28)) {
        a.prey = nearby.sort((b, c) => dist(a, b) - dist(a, c))[0]
        a.chase = 1.1 + random() * 0.92
      }
    }
  }

  function update(dt) {
    for (const a of animals) {
      a.fade = clamp(a.fade + (a.cell >= 0 ? 1 : -1) * dt * 3, 0, 1)
      a.root.visible = a.contact.visible = a.fade > 0.001
      if (!a.root.visible) continue
      a.timer -= dt
      a.rest -= dt
      a.chase -= dt
      if (a.timer <= 0 && a.cell >= 0) wander(a)
      let dx = a.tx - a.x,
        dz = a.tz - a.z
      let fast = false
      if (a.fox && a.chase > 0 && a.prey?.cell >= 0) {
        dx = a.prey.x - a.x
        dz = a.prey.z - a.z
        fast = true
        if (Math.hypot(dx, dz) < 0.69) a.chase = 0
      }
      if (!fast && Math.hypot(dx, dz) < 0.14 && a.rest <= 0) a.rest = a.timer
      if (a.rest > 0 && !fast) dx = dz = 0
      // Separation and flight impulses are local to the animated representatives.
      for (const b of animals) {
        if (a === b || b.cell < 0) continue
        const d = dist(a, b)
        const flee = !a.fox && b.fox && d < 1.9
        const reach = flee ? 1.9 : a.fox || b.fox ? 0.92 : 0.68
        if (d < reach && d > 0.0001) {
          const push = ((reach - d) / d) * (flee ? 4 : 1.18)
          dx += (a.x - b.x) * push
          dz += (a.z - b.z) * push
          if (flee) fast = true
        }
      }
      for (const [x, z, s] of trees) {
        const d = Math.hypot(a.x - x, a.z - z)
        if (d < 0.53 + s * 0.4 && d > 0.001) {
          const push = ((0.53 + s * 0.4 - d) / d) * 5
          dx += (a.x - x) * push
          dz += (a.z - z) * push
        }
      }
      const distance = Math.hypot(dx, dz)
      const speed = distance < 0.07 ? 0 : fast ? 1 : clamp(distance * 0.65, 0.32, 0.78)
      a.pace = damp(a.pace, speed, 10, dt)
      if (distance > 0.06) {
        const turn = Math.atan2(-dz, dx) - a.angle
        const diff = Math.atan2(Math.sin(turn), Math.cos(turn))
        a.angle += clamp(diff, -dt * 6, dt * 6)
        const step =
          Math.min(distance, a.pace * (a.fox ? 2.48 : 2.03) * dt) * Math.max(0, Math.cos(diff))
        a.x = inside(a.x + Math.cos(a.angle) * step)
        a.z = inside(a.z - Math.sin(a.angle) * step)
      }
      const y = height(a.x, a.z)
      a.root.position.set(a.x, y + 0.025, a.z)
      a.root.rotation.y = a.angle
      a.root.scale.setScalar(a.size * a.fade)
      a.contact.position.set(a.x, y + 0.04, a.z)
      a.contact.rotation.y = a.angle
      a.contact.scale.set((a.fox ? 0.64 : 0.38) * a.fade, 1, 0.225 * a.fade)
      a.time += dt
      a.graze = damp(a.graze, a.pace < 0.1 && Math.sin(a.time * 1.72) > 0.08 ? 1 : 0, 6, dt)
      a.animate(a.time, a.pace, a.graze)
    }
  }
  function settle() {
    for (const a of animals) {
      a.fade = a.cell < 0 ? 0 : 1
      if (a.cell >= 0) {
        a.x = a.tx
        a.z = a.tz
        a.pace = 0
      }
    }
    update(0)
  }
  return { group, sync, update, settle }
}
