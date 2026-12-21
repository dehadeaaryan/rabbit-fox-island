import * as THREE from 'three'

const TAU = Math.PI * 2
const clamp = (x, a, b) => Math.max(a, Math.min(x, b))
export const trees = [
  [-6.1, 2.7, 1.05],
  [-5.6, -5.55, 0.83],
  [4.9, -6.2, 0.94],
  [6.8, -0.75, 0.59],
]
export const cellAt = (x, z) =>
  clamp(Math.floor(x / 2 + 4), 0, 7) + 8 * clamp(Math.floor(z / 2 + 4), 0, 7)

export function height(x, z) {
  const rim = Math.max(Math.abs(x), Math.abs(z))
  return (
    1.09 +
    0.11 * Math.sin(0.87 * x + 0.32 * z) +
    0.085 * Math.sin(1.18 * z - x * 0.29) +
    0.03 * Math.sin(2 * x + 1.6 * z) +
    0.21 * Math.cos(x * 0.59) * Math.sin(0.55 * z) -
    0.17 * Math.max(0, rim - 7) ** 2
  )
}

// Terrain noise is separate from ecological randomness and never changes on reset.
function seeded() {
  let n = 1804
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}

class Batch {
  points = []
  colors = []
  bends = []
  tri(a, b, c, color, bends = null) {
    this.points.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) this.colors.push(color.r, color.g, color.b)
    if (bends) this.bends.push(...bends)
  }
  mesh(cast = true, double = false) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    if (this.bends.length) g.setAttribute('bend', new THREE.Float32BufferAttribute(this.bends, 1))
    g.computeVertexNormals()
    const obj = new THREE.Mesh(
      g,
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: double ? THREE.DoubleSide : THREE.FrontSide,
      }),
    )
    obj.castShadow = cast
    obj.receiveShadow = true
    return obj
  }
}

const stone = new THREE.IcosahedronGeometry(1, 0)
const crown = new THREE.IcosahedronGeometry(1, 1)
const cylinder = new THREE.CylinderGeometry(0.62, 1, 1, 7, 1).toNonIndexed()
const p = new THREE.Vector3()
const up = new THREE.Vector3(0, 1, 0)
const rgb = (hex, value = 1) => new THREE.Color(hex).multiplyScalar(value)

export function makeTerrain() {
  const group = new THREE.Group()
  const roll = seeded()
  const pick = (arr) => arr[Math.floor(roll() * arr.length)]
  const range = (a, b) => a + (b - a) * roll()
  const land = new Batch(),
    scenery = new Batch(),
    blades = new Batch(),
    flowers = new Batch()
  function part(geo, loc, dim, color, rotation) {
    const attr = geo.attributes.position
    const q =
      rotation ||
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(range(-0.21, 0.21), roll() * TAU, range(-0.23, 0.23)),
      )
    function point(i) {
      p.fromBufferAttribute(attr, i)
      p.x *= dim[0]
      p.y *= dim[1]
      p.z *= dim[2]
      p.applyQuaternion(q)
      return [p.x + loc[0], p.y + loc[1], p.z + loc[2]]
    }
    for (let i = 0; i < attr.count; i += 3) {
      const a = point(i),
        b = point(i + 1),
        c = point(i + 2)
      scenery.tri(a, b, c, rgb(color, range(0.88, 1.09)))
    }
  }
  function limb(a, b, radius, color) {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    part(
      cylinder,
      a.map((v, i) => (v + b[i]) / 2),
      [radius, dir.length(), radius],
      color,
      new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()),
    )
  }

  // Rounded corners and an irregular, continuous cutaway bank underneath the turf.
  const N = 56
  const points = []
  for (let j = 0; j <= N; j++) {
    const row = []
    for (let i = 0; i <= N; i++) {
      let x = (16 * i) / N - 8,
        z = (16 * j) / N - 8
      const round = Math.max(0, Math.min(Math.abs(x), Math.abs(z)) - 7.18)
      x -= Math.sign(x) * round * round * 0.39
      z -= Math.sign(z) * round * round * 0.39
      x += range(-0.09, 0.09)
      z += range(-0.09, 0.09)
      row.push([x, height(x, z), z])
    }
    points.push(row)
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = points[j][i],
        b = points[j + 1][i],
        c = points[j + 1][i + 1],
        d = points[j][i + 1]
      const color = rgb(0x4e9429).lerp(
        rgb(0xa5ba35),
        0.49 + 0.21 * Math.sin(a[0] * 1.7 + a[2]) + 0.25 * Math.sin(a[2] * 1.34),
      )
      land.tri(a, b, c, color.clone().multiplyScalar(range(0.94, 1.04)))
      land.tri(a, c, d, color)
    }
  const shore = [
    ...points[0],
    ...points.slice(1).map((r) => r[N]),
    ...points[N].slice(0, N).reverse(),
    ...points
      .slice(1, N)
      .reverse()
      .map((r) => r[0]),
  ]
  const boulders = [0x73716c, 0x877868, 0x938476, 0x645b57, 0x82756b, 0x58535a, 0x998c79]
  for (let i = 0; i < shore.length; i++) {
    const a = shore[i],
      b = shore[(i + 1) % shore.length]
    const [x, y, z] = a
    const e = [x * 0.977, y - 0.18, z * 0.977],
      f = [b[0] * 0.977, b[1] - 0.18, b[2] * 0.977]
    const g = [x, -0.38, z],
      h = [b[0], -0.38, b[2]]
    const earth = rgb(0x625043, range(0.8, 1.1))
    scenery.tri(a, b, e, rgb(0x69832e))
    scenery.tri(b, f, e, rgb(0x647b2a))
    scenery.tri(e, f, g, earth)
    scenery.tri(f, h, g, earth)
    if (i % 2 === 0) {
      part(
        stone,
        [x * 0.999, y * 0.28, z * 0.999],
        [range(0.38, 0.69), y * range(0.56, 0.77), range(0.37, 0.68)],
        pick(boulders),
      )
      const size = range(0.15, 0.46)
      part(
        stone,
        [x * 1.044, 0.04, z * 1.044],
        [size, size * range(0.55, 1.12), size],
        pick(boulders),
      )
      if (roll() < 0.37)
        part(stone, [x * 1.09, 0.018, z * 1.09], [0.18, 0.13, 0.23], pick(boulders))
    }
  }

  // Broad, faceted tree crowns supported by angled forks and exposed roots.
  function tree(x, z, s) {
    const y = height(x, z) - 0.07
    const at = (i, j, k) => [x + i * s, y + j * s, z + k * s]
    const wood = 0x75412a
    limb(at(0, -0.12, 0), at(0.17, 1.26, -0.1), 0.32 * s, wood)
    limb(at(0.17, 1.18, -0.1), at(-0.1, 2.33, 0.04), 0.21 * s, 0x82482b)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU,
        u = Math.sin(a),
        v = Math.cos(a)
      limb(at(0.06, 0.39, 0), at(0.55 * u, 0.025, 0.55 * v), 0.14 * s, wood)
      const end = at(u * 0.93, range(1.93, 2.56), v * 0.89)
      limb(at(0.14, 1.1 + i * 0.11, -0.07), end, 0.128 * s, wood)
      const tone = pick([0x76972e, 0x52822d, 0x8aa62d, 0x578735, 0x649227])
      part(crown, end, [0.91 * s, 0.69 * s, 0.87 * s], tone)
      part(stone, at(u * 1.34, 2.22, v * 1.38), [0.67 * s, 0.47 * s, 0.74 * s], tone)
    }
    part(crown, at(-0.24, 2.95, 0.08), [1.34 * s, 0.92 * s, 1.23 * s], 0x9db732)
    part(stone, at(0.87, 2.89, -0.25), [0.87 * s, 0.68 * s, 0.86 * s], 0xb2bf39)
    part(stone, at(-0.66, 3.26, 0.39), [0.76 * s, 0.6 * s, 0.75 * s], 0xacc537)
  }
  for (const t of trees) tree(...t)
  for (let i = 0; i < 70; i++) {
    let x = range(-7.78, 7.78),
      z = range(-7.78, 7.78)
    if (i < 56) {
      const side = pick([-1, 1]) * range(7.24, 7.83)
      if (i % 2) x = side
      else z = side
    }
    const s = range(0.13, 0.43),
      y = height(x, z)
    const leaf = roll() < 0.59
    for (let k = 0; k < 4; k++) {
      const r = s * range(0.46, 1.09)
      part(
        stone,
        [x + range(-s, s), y + r * 0.21, z + range(-s, s)],
        [r, r * (leaf ? 1 : 0.62), r],
        leaf ? pick([0x5a8928, 0x79a228, 0xa0b630, 0x739a1d]) : pick(boulders),
      )
    }
  }

  // Each clump uses a few tapering triangles. Tip motion runs on the GPU.
  for (let i = 0; i < 15800; i++) {
    const x = range(-7.91, 7.91),
      z = range(-7.91, 7.91),
      y = height(x, z) - 0.029
    if (Math.min(Math.abs(x), Math.abs(z)) > 7.58) continue
    const lush = 0.53 + 0.22 * Math.sin(2.1 * x + z) + 0.25 * Math.sin(2.63 * z - 0.7 * x)
    const h =
      range(0.1, 0.29) * (0.48 + lush) +
      Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 7.2) * 0.18
    const green = rgb(
      pick([0x92b934, 0x7eaa22, 0xbdcc47, 0x669630, 0x97bc2c, 0xc4cc42]),
      range(0.85, 1.18),
    )
    for (let n = 0; n < 3; n++) {
      const t = range(0, TAU),
        u = Math.sin(t),
        v = Math.cos(t)
      const w = range(0.018, 0.057),
        dx = range(-0.065, 0.065),
        dz = range(-0.065, 0.065)
      const len = h * range(0.65, 1.22)
      blades.tri(
        [x + dx - u * w, y, z + dz - v * w],
        [x + dx + u * w, y, z + dz + v * w],
        [x + dx + len * (0.25 + v * 0.39), y + len, z + dz - len * u * 0.44],
        green,
        [0, 0, len],
      )
    }
  }

  for (let i = 0; i < 90; i++) {
    const cx = range(-7.42, 7.42),
      cz = range(-7.42, 7.42)
    const tone = pick([0xfff7cc, 0xfffcdb, 0xffb612, 0xffaa04, 0xf39613, 0xbb77ed])
    for (let k = 0; k < 8; k++) {
      const x = cx + range(-0.42, 0.42),
        z = cz + range(-0.42, 0.42),
        y = height(x, z)
      const h = range(0.19, 0.47),
        r = range(0.047, 0.093)
      flowers.tri(
        [x - 0.015, y - 0.02, z],
        [x + 0.015, y - 0.02, z],
        [x + 0.025, y + h, z],
        rgb(0x698121),
      )
      for (let j = 0; j < 5; j++) {
        const a = (j * TAU) / 5,
          b = a + 0.98
        flowers.tri(
          [x + 0.025, y + h, z],
          [x + 0.025 + r * Math.sin(a), y + h + 0.033, z + r * Math.cos(a)],
          [x + 0.025 + r * Math.sin(b), y + h + 0.03, z + r * Math.cos(b)],
          rgb(tone),
        )
      }
    }
  }
  const ground = land.mesh(false),
    grass = blades.mesh(false, true)
  group.add(ground, scenery.mesh(true, true), grass, flowers.mesh(false, true))

  // A tiny 8x8 texture carries vegetation levels. Linear filtering blends the cell edges.
  const data = new Uint8Array(64).fill(255)
  const field = new THREE.DataTexture(data, 8, 8, THREE.RedFormat)
  field.magFilter = field.minFilter = THREE.LinearFilter
  field.needsUpdate = true
  const wind = { value: 0 }
  for (const obj of [ground, grass]) {
    const sway = obj === grass
    obj.material.customProgramCacheKey = () => (sway ? 'blades' : 'ground')
    obj.material.onBeforeCompile = (shader) => {
      shader.uniforms.vegetationField = { value: field }
      shader.uniforms.wind = wind
      if (sway) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <normal_fragment_begin>',
          `
          #include <normal_fragment_begin>
          normal=normalize(mix(mat3(viewMatrix)*vec3(0.,1.,0.),normal,0.26));
        `,
        )
      }
      shader.vertexShader =
        'uniform sampler2D vegetationField; uniform float wind; ' +
        (sway ? 'attribute float bend;' : '') +
        '\n' +
        shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float growth=texture2D(vegetationField,position.xz/16.0+0.5).r;
        float meadow=smoothstep(0.065,0.81,growth);
        float sunlight=0.5+0.27*sin(position.x*0.66-position.z*0.38)+0.22*cos(1.37*position.z);
        vColor.rgb *= mix(vec3(0.62,0.82,0.74),vec3(1.17,1.1,0.98),sunlight);
        vColor.rgb=mix(vec3(0.59,0.348,0.105)*(0.63+vColor.g*0.78),vColor.rgb,meadow);
        ${
          sway
            ? `
          vColor.rgb *= mix(vec3(0.78,0.83,0.8),vec3(1.44,1.33,1.1),smoothstep(0.0,.29,bend));
          transformed.y-=bend*(1.0-meadow)*0.79;
          transformed.x+=bend*(0.17*sin(wind*1.86+position.z*1.7+position.x*.89)
                             +0.09*sin(wind*3.13-position.x*3.1))*meadow;
        `
            : ''
        }
      `,
      )
    }
  }
  return {
    group,
    ground,
    update(time, levels) {
      wind.value = time
      let dirty = false
      for (let i = 0; i < 64; i++) {
        const v = Math.round(levels[i] * 255)
        if (v !== data[i]) {
          data[i] = v
          dirty = true
        }
      }
      if (dirty) field.needsUpdate = true
    },
  }
}
