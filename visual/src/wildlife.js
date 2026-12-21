import * as THREE from 'three'
import { makeAnimal } from './animals.js'
import { capacity, destination, limits, pickCell } from './sampling.js'
import { height, trees } from './terrain.js'

const { clamp, damp, smoothstep } = THREE.MathUtils
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const inside = (n) => clamp(n, -7.42, 7.42)
const centerX = (i) => 2 * (i % 8) - 7
const centerZ = (i) => 2 * Math.floor(i / 8) - 7

// A spare rabbit lets a hunt finish even at the display limit.
const rigs = { rabbits: limits.rabbits + 1, foxes: limits.foxes }
const fadeRate = 2.8
const fadeEnd = 1.76

// After a fall, a few flecks drift above the grass. Use one shared draw call.
function makeFlecks() {
  const count = 7
  const mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial(),
    (rigs.rabbits + rigs.foxes) * count,
  )
  const point = new THREE.Object3D()
  const colors = [0xffdb7b, 0xfffbdb, 0xffb746].map((hex) => new THREE.Color(hex))
  for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, colors[i % 3])
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  function draw(a) {
    for (let i = 0; i < count; i++) {
      const p = (a.death.age - 0.62 - i * 0.06) / 1.24
      if (p <= 0 || p >= 1) continue
      const theta = a.angle + 2.4 * i + p
      const spread = 0.12 + 0.44 * p
      const size = 0.058 * Math.sin(Math.PI * p) ** 0.55
      point.position.set(
        a.x + spread * Math.cos(theta) + 0.35 * p * p,
        a.root.position.y + 0.21 + (1.05 + (i % 3) * 0.3) * p,
        a.z + spread * Math.sin(theta),
      )
      point.rotation.set(p * 3 + i, theta, p * 4)
      point.scale.set(size, size * 1.7, size * 0.65)
      point.updateMatrix()
      mesh.setMatrixAt(mesh.count++, point.matrix)
    }
  }
  return { mesh, draw }
}

// Only the ecological model changes populations. The cast illustrates the
// recorded events, without assigning persistent IDs to simulated individuals.
export function makeWildlife() {
  const group = new THREE.Group()
  const animals = []
  let seed = 0,
    huntCooldown = 0
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const flecks = makeFlecks()
  group.add(flecks.mesh)
  const shadow = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
  const shade = new THREE.MeshBasicMaterial({
    color: 0x302312,
    opacity: 0.21,
    transparent: true,
    depthWrite: false,
  })
  for (const kind of ['rabbit', 'fox']) {
    const fox = kind === 'fox'
    const key = fox ? 'foxes' : 'rabbits'
    for (let i = 0; i < rigs[key]; i++) {
      const { root, animate, setOpacity } = makeAnimal(kind, i)
      const contact = new THREE.Mesh(shadow, shade)
      root.name = kind
      group.add(root, contact)
      animals.push({
        fox,
        key,
        root,
        animate,
        setOpacity,
        contact,
        size: (fox ? 1.17 : 0.98) * (0.95 + (0.11 * (i % 3)) / 2),
      })
    }
  }

  function wander(a) {
    a.tx = inside(centerX(a.cell) + (random() - 0.5) * 1.65)
    a.tz = inside(centerZ(a.cell) + (random() - 0.5) * 1.65)
    a.rest = 0
    a.timer = 1.8 + random() * 3.2
  }

  function enter(a, index, reset, newborn) {
    a.cell = index
    a.death = null
    a.pace = a.graze = a.chase = 0
    a.prey = null
    a.time = random() * 15
    a.angle = (random() - 0.5) * 6.28
    a.fade = reset ? 1 : -random() * (newborn ? 2.2 : 0.4)
    a.growth = newborn ? 0 : 1
    // Prefer open patches, including on the very first frame and at the shore.
    for (let i = 0; i < 10; i++) {
      wander(a)
      a.x = a.tx
      a.z = a.tz
      if (trees.some(([x, z, s]) => Math.hypot(a.x - x, a.z - z) < 0.54 + 0.4 * s)) continue
      if (
        !animals.some((b) => a !== b && b.cell >= 0 && dist(a, b) < (a.fox || b.fox ? 1.14 : 0.76))
      )
        break
    }
    a.timer = a.rest = random() * 2.3
  }

  // Choose departures from yesterday's source cells, before migration.
  // Scale changes and animals leaving a square do not count as deaths.
  function departures(pool, rows, target) {
    const active = pool.filter((a) => a.cell >= 0)
    let remove = active.length - target
    const fox = pool[0].fox
    const losses = rows.map((r) => (fox ? r.foxDeaths : r.eaten + r.rabbitDeaths))
    const hunters = animals.filter((a) => a.fox && a.cell >= 0 && a.fade >= 1 && !a.prey?.death)
    let victim,
      hunter,
      nearest = 3.4
    if (!fox && huntCooldown <= 0 && remove >= 0) {
      for (const a of active) {
        if (!rows[a.cell].eaten || a.fade < 1) continue
        for (const b of hunters) {
          const d = dist(a, b)
          if (d < nearest) {
            nearest = d
            hunter = b
            victim = a
          }
        }
      }
    }
    // A catch can occur even when rounding keeps the sample size unchanged.
    // In that case another representative joins the scene from a populated cell.
    if (victim) {
      losses[victim.cell]--
      victim.cell = -1
      victim.death = { hunter, age: -clamp((nearest - 0.6) / 2.3 + 0.32, 0.35, 1.5) }
      hunter.prey = victim
      hunter.chase = 2.1
      huntCooldown = 14
      if (remove === 0) return fadeEnd - victim.death.age
      remove--
    }
    if (remove <= 0) return
    active.sort((a, b) => (losses[b.cell] || 0) - (losses[a.cell] || 0))
    for (const a of active) {
      if (remove <= 0) break
      if (a.cell < 0) continue
      if (losses[a.cell] > 0 && a.fade > 0) {
        losses[a.cell]--
        a.death = { age: -random() * 0.35 }
      }
      a.cell = -1
      remove--
    }
  }

  function sync(world, rows, counts, reset = !rows) {
    if (reset) {
      seed = world.seed
      huntCooldown = 0
      for (const a of animals) {
        a.cell = -1
        a.fade = 0
        a.death = a.prey = null
      }
    }
    const { cells } = world
    for (const key of ['foxes', 'rabbits']) {
      const pool = animals.filter((a) => a.key === key)
      const slots = cells.map((c) => capacity(key, c[key]))
      const target = counts[key]
      const replacementDelay = rows && departures(pool, rows, target)
      let current = 0
      for (const a of pool) {
        if (a.cell < 0) continue
        const to =
          current >= target ? -1 : rows ? destination(rows[a.cell], key, slots, random) : a.cell
        if (to !== a.cell) {
          a.cell = to
          if (to >= 0) wander(a)
        }
        if (to >= 0) {
          slots[to]--
          current++
        }
      }
      // Reuse hidden rigs first so a visible animal is never dragged across
      // the island to replace one on the opposite shore.
      const free = pool.filter((a) => a.cell < 0)
      const busy = (a) => (a.death ? 2 : a.fade > 0 ? 1 : 0)
      free.sort((a, b) => busy(a) - busy(b))
      for (const a of free) {
        if (current >= target) break
        // In the uniform case put the first fox in the open central meadow.
        // It can be the only visible predator in the proportional view.
        const lead = reset && a.fox && current === 0 && world.scenario === 1 && slots[36]
        const index = lead ? 36 : pickCell(cells, key, slots, random)
        if (index < 0) break
        const source = rows?.[index]
        enter(a, index, reset, source && (a.fox ? source.foxBirths : source.rabbitBirths))
        if (lead) a.angle = -0.14
        // Wait until the outgoing rabbit disappears before showing its successor.
        if (replacementDelay && current === target - 1) a.fade = -fadeRate * replacementDelay
        slots[index]--
        current++
      }
    }
    for (const a of animals) {
      if (!a.fox || a.cell < 0 || a.prey?.death) continue
      const nearby = animals.filter((b) => !b.fox && b.cell >= 0 && b.fade > 0 && dist(a, b) < 3.8)
      if (nearby.length && (reset || rows?.[a.cell].eaten > 0 || random() < 0.28)) {
        a.prey = nearby.sort((b, c) => dist(a, b) - dist(a, c))[0]
        a.chase = 1.1 + random() * 0.92
      }
    }
  }

  function steer(a, dt) {
    a.timer -= dt
    a.rest -= dt
    a.chase -= dt
    if (a.timer <= 0 && a.cell >= 0) wander(a)
    let dx = a.tx - a.x,
      dz = a.tz - a.z
    let fast = false
    const hunting = a.prey?.death?.hunter === a
    if (hunting || (a.fox && a.chase > 0 && a.prey?.cell >= 0)) {
      dx = a.prey.x - a.x
      dz = a.prey.z - a.z
      fast = true
      if (hunting && (Math.hypot(dx, dz) < 1.06 || a.prey.death.age > 0.35)) {
        fast = false
        a.rest = 0.32
        a.chase = 0
        if (a.prey.death.age > 1.02) a.prey = null
      } else if (Math.hypot(dx, dz) < 0.69) a.chase = 0
    }
    if (!fast && Math.hypot(dx, dz) < 0.14 && a.rest <= 0) a.rest = a.timer
    if (a.rest > 0 && !fast) dx = dz = 0
    // Separation and flight impulses are local to the animated representatives.
    for (const b of animals) {
      if (a === b || b.cell < 0 || b.fade <= 0) continue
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
        Math.min(distance, a.pace * (hunting ? 3.04 : a.fox ? 2.48 : 2.03) * dt) *
        Math.max(0, Math.cos(diff))
      a.x = inside(a.x + Math.cos(a.angle) * step)
      a.z = inside(a.z - Math.sin(a.angle) * step)
    }

    const grazing = a.pace < 0.1 && (hunting || Math.sin(a.time * 1.72) > 0.08)
    a.graze = damp(a.graze, grazing ? 1 : 0, 6, dt)
  }

  // One last short dash before contact. Keep the target close enough for a
  // pounce and let it finish turning even when it is pinned against the shore.
  function evade(a, dt) {
    const hunter = a.death.hunter
    const angle = Math.atan2(hunter.z - a.z, a.x - hunter.x) - a.angle
    a.angle += clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -dt * 8, dt * 8)
    a.pace = damp(a.pace, 0.56, 9, dt)
    a.graze = damp(a.graze, 0, 10, dt)
    const step = 0.58 * dt * Math.max(0, Math.cos(angle))
    a.x = inside(a.x + Math.cos(a.angle) * step)
    a.z = inside(a.z - Math.sin(a.angle) * step)
  }

  function update(dt) {
    huntCooldown -= dt
    flecks.mesh.count = 0
    for (const a of animals) {
      if (a.death) {
        a.death.age += dt
        a.fade = 1 - smoothstep(a.death.age, 1.02, fadeEnd)
        flecks.draw(a)
        if (a.death.age > 2.23) a.death = null
      } else if (a.cell >= 0) {
        a.fade = Math.min(1, a.fade + dt * fadeRate)
      } else {
        a.fade = Math.max(0, a.fade - dt * fadeRate)
      }
      a.root.visible = a.contact.visible = a.fade > 0.001
      if (!a.root.visible) continue
      a.time += dt
      const fall = a.death ? clamp(a.death.age / 0.8, 0, 1) : 0
      if (a.cell >= 0) {
        steer(a, dt)
        a.growth = Math.min(1, a.growth + dt / 5)
      } else if (a.death?.hunter && a.death.age < 0) {
        evade(a, dt)
      }
      const leap = a.prey?.death?.hunter === a ? smoothstep(a.prey.death.age, -0.42, 0.05) : 0
      const bob = 0.18 * Math.sin(Math.PI * leap)
      const size = 0.55 + 0.45 * smoothstep(a.growth, 0, 1)
      const y = height(a.x, a.z)
      a.root.position.set(a.x, y + 0.025 + bob, a.z)
      a.root.rotation.set(0, a.angle, 0.17 * Math.sin(2 * Math.PI * leap), 'YXZ')
      a.root.scale.setScalar(a.size * size)
      a.setOpacity(a.fade)
      a.contact.position.set(a.x, y + 0.04, a.z)
      a.contact.rotation.y = a.angle
      const shadowScale = a.fade * size * (1 - bob)
      a.contact.scale.set(
        (a.fox ? 0.64 : 0.38) * shadowScale,
        1,
        (0.225 + 0.08 * fall) * shadowScale,
      )
      a.animate(a.time, a.pace, a.graze, fall)
    }
    flecks.mesh.visible = flecks.mesh.count > 0
    if (flecks.mesh.visible) flecks.mesh.instanceMatrix.needsUpdate = true
  }
  function settle(reposition = true) {
    for (const a of animals) {
      a.death = null
      a.fade = a.cell < 0 ? 0 : 1
      if (a.cell >= 0 && reposition) {
        a.x = a.tx
        a.z = a.tz
        a.pace = 0
      }
    }
    update(0)
  }
  return { group, sync, update, settle }
}
