import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { makeOcean } from './ocean.js'
import { makeTerrain, cellAt, height } from './terrain.js'
import { makeWildlife } from './wildlife.js'

function overlay() {
  const v = []
  for (let i = -6; i <= 6; i += 2) {
    for (let j = -8; j < 8; j += 0.25) {
      for (const k of [j, j + 0.25]) v.push(i, height(i, k) + 0.055, k)
      for (const k of [j, j + 0.25]) v.push(k, height(k, i) + 0.055, i)
    }
  }
  const lines = new THREE.BufferGeometry()
  lines.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  const grid = new THREE.LineSegments(
    lines,
    new THREE.LineBasicMaterial({
      color: 0xfffdcf,
      transparent: true,
      opacity: 0.76,
      depthTest: false,
      depthWrite: false,
    }),
  )
  grid.renderOrder = 4
  grid.visible = false
  const plane = new THREE.PlaneGeometry(1.99, 1.99, 10, 10).rotateX(-Math.PI / 2)
  const tile = new THREE.Mesh(
    plane,
    new THREE.MeshBasicMaterial({
      color: 0xffdf68,
      transparent: true,
      opacity: 0.4,
      depthTest: false,
      depthWrite: false,
    }),
  )
  tile.renderOrder = 3
  tile.visible = false
  tile.frustumCulled = false
  function highlight(index) {
    tile.visible = index >= 0
    if (index < 0) return
    tile.position.set((index % 8) * 2 - 7, 0, Math.floor(index / 8) * 2 - 7)
    const attr = plane.attributes.position
    for (let i = 0; i < attr.count; i++) {
      attr.setY(i, height(attr.getX(i) + tile.position.x, attr.getZ(i) + tile.position.z) + 0.045)
    }
    attr.needsUpdate = true
  }
  return { grid, tile, highlight }
}

export function makeIsland(canvas, inspect) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x226887)
  const camera = new THREE.PerspectiveCamera(25.2, 1, 0.15, 620)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.09
  controls.maxPolarAngle = Math.PI * 0.395
  controls.minPolarAngle = 0.12
  controls.rotateSpeed = 0.65
  controls.zoomSpeed = 1.1
  controls.maxTargetRadius = 6.3
  controls.screenSpacePanning = false
  controls.panSpeed = 0.78
  const home = new THREE.Vector3(0.432, 0.524, 0.735).normalize()
  const east = new THREE.Vector3(home.z, 0, -home.x).normalize()
  const direction = new THREE.Vector3()
  let distance
  function resize() {
    const ratio = innerWidth / innerHeight
    camera.aspect = ratio
    const d = Math.max(43.7, 55.5 / ratio)
    const zoom = distance ? camera.position.distanceTo(controls.target) / distance : 1
    distance = d
    controls.maxDistance = d * 1.32
    controls.minDistance = 11
    if (camera.position.lengthSq()) {
      camera.position
        .sub(controls.target)
        .setLength(d * zoom)
        .add(controls.target)
    }
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, 1.65, Math.sqrt(3300000 / (innerWidth * innerHeight))),
    )
    renderer.setSize(innerWidth, innerHeight, false)
  }
  function resetView() {
    controls.reset()
    controls.target.set(-0.51, -0.19, 0.3)
    camera.position.copy(home).multiplyScalar(distance).add(controls.target)
    controls.update()
  }
  resize()
  resetView()
  window.addEventListener('resize', resize)
  const sky = new THREE.HemisphereLight(0xfff8e5, 0xb8a08f, 1.69)
  const sun = new THREE.DirectionalLight(0xffe1ab, 2.35)
  sun.position.set(-12, 11, -7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -13,
    right: 13,
    top: 13,
    bottom: -13,
    near: 0.5,
    far: 45,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.022
  sun.shadow.bias = -0.00025
  sun.shadow.radius = 2
  const fill = new THREE.DirectionalLight(0xd1e7ff, 0.45)
  fill.position.set(6, 6, 9)
  const terrain = makeTerrain(),
    sea = makeOcean(),
    wildlife = makeWildlife(),
    layers = overlay()
  scene.add(sky, sun, fill, terrain.group, sea.mesh, wildlife.group, layers.grid, layers.tile)

  const raycaster = new THREE.Raycaster()
  const cursor = new THREE.Vector2()
  function pick(event) {
    cursor.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2)
    raycaster.setFromCamera(cursor, camera)
    const hit = raycaster.intersectObject(terrain.ground, false)[0]
    return hit ? cellAt(hit.point.x, hit.point.z) : -1
  }
  let down,
    selected = -1
  canvas.addEventListener('pointerdown', (event) => {
    down = event.isPrimary && event.button === 0 ? [event.clientX, event.clientY] : null
    canvas.classList.add('grabbing')
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!down && selected === -1 && layers.grid.visible && event.pointerType === 'mouse')
      layers.highlight(pick(event))
  })
  canvas.addEventListener('pointerleave', () => {
    if (selected === -1) layers.highlight(-1)
  })
  canvas.addEventListener('pointerup', (event) => {
    canvas.classList.remove('grabbing')
    if (down && Math.hypot(event.clientX - down[0], event.clientY - down[1]) < 5) {
      const index = pick(event)
      inspect(index === selected ? -1 : index)
    }
    down = null
  })
  const levels = new Float32Array(64)
  let cells,
    clock = 0
  return {
    resetView,
    toggleGrid(on) {
      layers.grid.visible = on
      layers.highlight(selected)
    },
    select(index) {
      selected = index
      layers.highlight(index)
    },
    zoom(scale) {
      const r = THREE.MathUtils.clamp(
        camera.position.distanceTo(controls.target) * scale,
        controls.minDistance,
        controls.maxDistance,
      )
      camera.position.sub(controls.target).setLength(r).add(controls.target)
      controls.update()
    },
    setWorld(world, rows, counts) {
      cells = world.cells
      if (!rows) {
        clock = 0
        cells.forEach((c, i) => {
          levels[i] = c.vegetation
        })
      }
      wildlife.sync(world, rows, counts)
    },
    resample(world, counts, paused) {
      wildlife.sync(world, null, counts, false)
      if (paused) wildlife.settle(false)
    },
    settle() {
      cells.forEach((c, i) => {
        levels[i] = c.vegetation
      })
      wildlife.settle()
    },
    render(dt, light, exitTime = 0) {
      controls.update()
      clock += dt
      // One moving key light casts shadows and drives the ocean reflection.
      // Narrow the arc on portrait displays so both reflections fit the opening view.
      // Use the original camera axis so orbiting still moves the reflection naturally.
      const width = Math.min(1, camera.aspect / 1.6)
      direction.copy(light.direction)
      direction.addScaledVector(east, direction.dot(east) * (width - 1)).normalize()
      sun.position.copy(direction).multiplyScalar(19)
      sun.color.copy(light.beam)
      sun.intensity = light.power
      sky.color.copy(light.sky)
      sky.groundColor.copy(light.bounce)
      sky.intensity = light.ambient
      fill.color.copy(light.fill)
      fill.intensity = light.rim
      for (let i = 0; i < 64; i++)
        levels[i] = THREE.MathUtils.damp(levels[i], cells[i].vegetation, 2, dt)
      sea.update(clock, light, direction)
      terrain.update(clock, levels)
      wildlife.update(dt + exitTime)
      renderer.render(scene, camera)
    },
  }
}
