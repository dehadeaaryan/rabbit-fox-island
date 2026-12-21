import * as THREE from 'three'

// One draw per animal. Triangles are attached rigidly to a single joint so
// moving parts keep their faceted silhouettes, including at the knees.
const coat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  flatShading: true,
})
const models = new Map()
const unit = new THREE.DodecahedronGeometry(1).getAttribute('position')
const { sin, cos, PI } = Math
const ink = 0x211923
const glint = 0xfffef9

// All parts are sculpted in the same bind pose (+X forward, +Y up).
function sculpt() {
  const joints = []
  const positions = [],
    colors = [],
    indices = [],
    weights = []
  const tint = new THREE.Color()

  function joint(name, parent, x, y, z = 0) {
    joints.push({ name, parent, pivot: new THREE.Vector3(x, y, z) })
  }

  function triangle(color, a, b, c) {
    tint.setHex(color)
    positions.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) {
      indices.push(joints.length - 1, 0, 0, 0)
      weights.push(1, 0, 0, 0)
      colors.push(tint.r, tint.g, tint.b)
    }
  }

  // Each ring is [center x, y, z, radius in perpendicular XY direction, radius Z].
  // Order rings from tail to nose, or foot to shoulder for vertical sweeps.
  function sweep(vertical, paint, rings, sides = 8) {
    let prev
    for (let i = 0; i < rings.length; i++) {
      const [x, y, z, r, w] = rings[i]
      const points = []
      for (let k = 0; k < sides; k++) {
        const angle = (2 * PI * k) / sides
        points.push(
          vertical
            ? [x + r * cos(angle), y, z - w * sin(angle)]
            : [x, y + r * cos(angle), z + w * sin(angle)],
        )
      }
      if (prev) {
        for (let k = 0; k < sides; k++) {
          const next = (k + 1) % sides
          const color =
            typeof paint === 'function' ? paint(i - 1, cos((2 * PI * (k + 0.5)) / sides)) : paint
          if (rings[i - 1][3]) triangle(color, prev[k], prev[next], points[k])
          if (r) triangle(color, prev[next], points[next], points[k])
        }
      }
      prev = points
    }
  }

  function oval(color, x, y, z, rx, ry, rz, pitch = 0, yaw = 0) {
    const rotation = new THREE.Euler(0, yaw, pitch, 'YXZ')
    const p = new THREE.Vector3()
    const point = (i) => {
      p.fromBufferAttribute(unit, i)
      p.set(p.x * rx, p.y * ry, p.z * rz).applyEuler(rotation)
      return [p.x + x, p.y + y, p.z + z]
    }
    for (let i = 0; i < unit.count; i += 3) triangle(color, point(i), point(i + 1), point(i + 2))
  }

  function finish() {
    const mesh = new THREE.BufferGeometry()
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    mesh.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
    mesh.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
    mesh.computeVertexNormals()
    return { mesh, joints }
  }

  return {
    joint,
    oval,
    finish,
    lengthwise: (paint, rings, sides) => sweep(false, paint, rings, sides),
    upright: (paint, rings, sides) => sweep(true, paint, rings, sides),
  }
}

function rabbit(variant) {
  const { joint, oval, lengthwise, upright, finish } = sculpt()
  const fur = [0xffedce, 0xe6ba8c, 0xfff8eb, 0xd7a26f][variant]
  const bib = 0xfff7e6
  const pink = 0xef9182

  joint('base', null, 0, 0)
  joint('body', 'base', -0.145, 0.23)
  lengthwise(
    (_, top) => (top < -0.52 ? bib : fur),
    [
      [-0.321, 0.22, 0, 0, 0],
      [-0.272, 0.239, 0, 0.126, 0.127],
      [-0.151, 0.247, 0, 0.199, 0.176],
      [-0.046, 0.238, 0, 0.18, 0.155],
      [0.089, 0.249, 0, 0.152, 0.134],
      [0.164, 0.263, 0, 0.11, 0.107],
      [0.221, 0.264, 0, 0, 0],
    ],
    10,
  )

  joint('tail', 'body', -0.276, 0.21)
  oval(bib, -0.333, 0.249, 0, 0.091, 0.088, 0.082)

  for (const s of [-1, 1]) {
    const z = s * 0.097
    joint('back' + s, 'base', -0.159, 0.228, z)
    oval(fur, -0.165, 0.183, z, 0.148, 0.174, 0.106, -0.49)
    joint('heel' + s, 'back' + s, -0.209, 0.055, z)
    oval(bib, -0.122, 0.047, z, 0.15, 0.051, 0.067, -0.021)
    joint('front' + s, 'base', 0.106, 0.222, z)
    oval(fur, 0.115, 0.143, z * 0.89, 0.054, 0.126, 0.054, 0.08)
    oval(bib, 0.162, 0.042, z * 0.89, 0.086, 0.046, 0.052)
  }

  joint('head', 'body', 0.147, 0.348)
  lengthwise(
    (_, top) => (top < -0.47 ? bib : fur),
    [
      [0.067, 0.372, 0, 0, 0],
      [0.124, 0.376, 0, 0.107, 0.104],
      [0.226, 0.381, 0, 0.151, 0.157],
      [0.276, 0.377, 0, 0.149, 0.161],
      [0.331, 0.366, 0, 0.129, 0.142],
      [0.382, 0.35, 0, 0.084, 0.103],
      [0.425, 0.323, 0, 0, 0],
    ],
    10,
  )
  for (const s of [-1, 1]) {
    oval(bib, 0.387, 0.311, s * 0.04, 0.06, 0.049, 0.068)
  }
  oval(0xb65c5c, 0.434, 0.337, 0, 0.018, 0.018, 0.027)

  joint('eyes', 'head', 0.335, 0.395)
  for (const s of [-1, 1]) {
    oval(ink, 0.336, 0.395, s * 0.125, 0.037, 0.05, 0.024, -0.1, s * 0.58)
    oval(glint, 0.352, 0.411, s * 0.138, 0.011, 0.013, 0.01)
  }

  for (const s of [-1, 1]) {
    const z = s * 0.076
    joint('ear' + s, 'head', 0.202, 0.474, z)
    upright(
      (i, front) => (i >= 1 && i <= 4 && front > 0.49 ? pink : fur),
      [
        [0.21, 0.424, z, 0, 0],
        [0.201, 0.523, z, 0.036, 0.038],
        [0.18, 0.638, z, 0.041, 0.059],
        [0.156, 0.745, z, 0.044, 0.071],
        [0.134, 0.834, z, 0.036, 0.053],
        [0.121, 0.897, z, 0.022, 0.032],
        [0.112, 0.939, z, 0, 0],
      ],
      12,
    )
  }
  return finish()
}

function fox(variant) {
  const { joint, oval, lengthwise, upright, finish } = sculpt()
  const red = [0xe36123, 0xec7120, 0xc84c17, 0xed6720][variant]
  const russet = 0xb13c17
  const cream = 0xffefd1
  const dark = 0x38232b

  joint('base', null, 0, 0)
  joint('body', 'base', -0.216, 0.417)
  lengthwise(
    (i, top) => {
      if (top < -0.68 || (i > 4 && top < 0)) return cream
      return top < -0.3 ? russet : red
    },
    [
      [-0.409, 0.408, 0, 0, 0],
      [-0.343, 0.417, 0, 0.126, 0.117],
      [-0.239, 0.424, 0, 0.167, 0.145],
      [-0.078, 0.416, 0, 0.141, 0.124],
      [0.102, 0.394, 0, 0.168, 0.132],
      [0.222, 0.405, 0, 0.186, 0.148],
      [0.321, 0.455, 0, 0.187, 0.138],
      [0.421, 0.501, 0, 0.107, 0.095],
      [0.467, 0.538, 0, 0, 0],
    ],
    10,
  )

  joint('tail', 'body', -0.301, 0.443)
  lengthwise(
    (i, top) => (i < 2 ? cream : top < -0.3 ? russet : red),
    [
      [-1.156, 0.487, 0, 0, 0],
      [-1.048, 0.427, 0, 0.068, 0.068],
      [-0.913, 0.389, 0, 0.12, 0.114],
      [-0.766, 0.388, 0, 0.144, 0.124],
      [-0.601, 0.442, 0, 0.119, 0.102],
      [-0.487, 0.472, 0, 0.076, 0.071],
      [-0.327, 0.445, 0, 0.055, 0.058],
      [-0.258, 0.418, 0, 0, 0],
    ],
  )

  for (const s of [-1, 1]) {
    const z = s * 0.094
    joint('back' + s, 'base', -0.224, 0.411, z)
    upright(
      (i) => (i < 2 ? russet : red),
      [
        [-0.319, 0.118, z, 0, 0],
        [-0.318, 0.169, z, 0.038, 0.032],
        [-0.217, 0.247, z, 0.073, 0.055],
        [-0.218, 0.334, z, 0.112, 0.076],
        [-0.252, 0.41, z, 0.097, 0.066],
        [-0.228, 0.512, z, 0, 0],
      ],
      6,
    )
    joint('heel' + s, 'back' + s, -0.306, 0.17, z)
    upright(
      dark,
      [
        [-0.307, 0.022, z, 0, 0],
        [-0.298, 0.054, z, 0.031, 0.031],
        [-0.318, 0.164, z, 0.04, 0.034],
        [-0.291, 0.205, z, 0, 0],
      ],
      6,
    )
    oval(dark, -0.267, 0.033, z, 0.073, 0.038, 0.047)

    joint('front' + s, 'base', 0.206, 0.396, z)
    upright(
      (i) => (i < 2 ? dark : red),
      [
        [0.195, 0.026, z, 0, 0],
        [0.195, 0.055, z, 0.033, 0.03],
        [0.186, 0.201, z, 0.043, 0.038],
        [0.193, 0.271, z, 0.059, 0.052],
        [0.222, 0.36, z, 0.084, 0.068],
        [0.225, 0.491, z, 0, 0],
      ],
      6,
    )
    joint('wrist' + s, 'front' + s, 0.196, 0.049, z)
    oval(dark, 0.234, 0.034, z, 0.077, 0.038, 0.045)
  }

  joint('head', 'body', 0.311, 0.513)
  lengthwise(
    (i, top) => (top < -0.25 || (i === 0 && top < 0.25) ? cream : red),
    [
      [0.193, 0.54, 0, 0, 0],
      [0.3, 0.55, 0, 0.13, 0.189],
      [0.4, 0.556, 0, 0.174, 0.194],
      [0.49, 0.552, 0, 0.157, 0.168],
      [0.55, 0.532, 0, 0.102, 0.115],
      [0.586, 0.501, 0, 0.069, 0.084],
      [0.671, 0.493, 0, 0.042, 0.044],
      [0.701, 0.497, 0, 0, 0],
    ],
    10,
  )
  for (const s of [-1, 1]) {
    lengthwise(
      (_, top) => (top > 0.5 ? red : cream),
      [
        [0.236, 0.547, s * 0.222, 0, 0],
        [0.367, 0.523, s * 0.145, 0.078, 0.059],
        [0.487, 0.49, s * 0.103, 0.046, 0.049],
        [0.56, 0.476, s * 0.091, 0, 0],
      ],
      6,
    )
    oval(dark, 0.612, 0.472, s * 0.067, 0.063, 0.006, 0.009, 0.026, s * 0.41)
  }
  oval(ink, 0.681, 0.508, 0, 0.037, 0.034, 0.048)

  joint('eyes', 'head', 0.524, 0.571)
  for (const s of [-1, 1]) {
    oval(ink, 0.521, 0.572, s * 0.132, 0.034, 0.037, 0.023, -0.18, s * 0.68)
    oval(glint, 0.54, 0.582, s * 0.142, 0.009, 0.01, 0.009)
    oval(0x692715, 0.513, 0.609, s * 0.132, 0.053, 0.012, 0.01, -0.38, s * 0.82)
  }
  for (const s of [-1, 1]) {
    const z = s * 0.111
    joint('ear' + s, 'head', 0.353, 0.65, z)
    upright(
      (i, front) => {
        if (i === 3 || front < -0.55) return dark
        if (front > 0.45 && i > 0) return i === 1 ? 0xb85844 : 0x7a332b
        return red
      },
      [
        [0.358, 0.558, z, 0, 0],
        [0.368, 0.659, z, 0.081, 0.091],
        [0.348, 0.753, z, 0.064, 0.074],
        [0.32, 0.846, z, 0.03, 0.034],
        [0.301, 0.922, z, 0, 0],
      ],
      8,
    )
  }
  return finish()
}

function rabbitMotion(b, t, pace, graze) {
  // A short crouch, a push from both long hind feet and a forefoot landing.
  const phase = (t * 1.93) % 1
  const flight = Math.min(1, phase / 0.68)
  const lift = pace * 4 * flight * (1 - flight)
  const tuck = pace * Math.max(0, sin(((phase - 0.68) * PI) / 0.32))
  const pitch = lift * cos(PI * flight)
  b.base.position.y = lift * 0.186
  b.body.position.y = 0.23 - 0.031 * tuck + 0.004 * sin(t * 4.3)
  b.body.rotation.z = 0.415 * pitch - 0.175 * graze
  b.head.rotation.z = -0.153 * pitch - 0.91 * graze + 0.044 * sin(t * 4)
  b.tail.rotation.z = -lift * 0.39 + 0.12 * sin(t * 5.6)
  for (const s of [-1, 1]) {
    const flick = Math.max(0, sin(t * 2.19 + s * 3.6)) ** 28
    const ear = b['ear' + s]
    ear.rotation.set(
      s * (0.185 + 0.06 * sin(t * 2 + s) + 0.2 * flick),
      -s * 0.48,
      0.33 * lift + 0.54 * graze + 0.32 * flick + s * 0.081,
    )
    b['back' + s].rotation.z = -1.1 * pitch + lift * 0.059
    b['heel' + s].rotation.z = -0.72 * lift + 0.33 * pitch
    b['front' + s].rotation.z = 0.31 * lift - 0.69 * pitch + s * 0.113 * lift
  }
}

function foxMotion(b, t, pace, graze) {
  const phase = t * 11.8
  const stride = pace * sin(phase)
  const bounce = stride * stride
  b.base.position.y = 0.016 * bounce
  b.body.position.y = 0.417 + 0.006 * sin(t * 3.5)
  b.body.rotation.z = -0.21 * graze - 0.05 * pace + 0.031 * bounce
  b.head.rotation.z = -1.047 * graze - 0.065 * pace + 0.035 * cos(t * 3.1)
  b.tail.rotation.y = 0.26 * sin(t * 3.31) + 0.14 * stride
  b.tail.rotation.z = 0.205 * (1 - pace) + 0.105 * sin(t * 4.3) - 0.14 * bounce
  for (const s of [-1, 1]) {
    const flick = Math.max(0, cos(t * 1.91 + s * 2)) ** 23
    b['ear' + s].rotation.set(0.18 * s, -0.285 * s, 0.21 * pace + 0.32 * flick + 0.18 * graze)
    // A trot uses the opposite fore and hind limb as a pair.
    const lift = pace * s * cos(phase)
    const fore = b['front' + s]
    const back = b['back' + s]
    fore.rotation.z = s * (0.067 + stride * 0.57)
    back.rotation.z = -s * (0.048 + stride * 0.52)
    fore.position.y = 0.396 + Math.max(0, lift) * 0.05
    back.position.y = 0.411 + Math.max(0, -lift) * 0.04
    b['wrist' + s].rotation.z = -fore.rotation.z - 0.85 * Math.max(0, lift)
    b['heel' + s].rotation.z = Math.max(0, -lift) * 0.36
  }
}

// Fold the legs before rolling onto a flank. The ears and tail follow a little later.
function fallMotion(b, bunny, side, fall) {
  const { smoothstep, lerp } = THREE.MathUtils
  const fold = smoothstep(fall, 0.02, 0.58)
  const tip = smoothstep(fall, 0.23, 0.81)
  const ears = smoothstep(fall, 0.18, 0.91)
  const tail = smoothstep(fall, 0.48, 1)
  const roll = side * ((bunny ? 1.56 : 1.46) * tip + 0.04 * sin(PI * smoothstep(fall, 0.58, 1)))
  b.base.rotation.x = roll
  // Offset the ground-level root as support shifts from the paws to the hip.
  b.base.position.y += bunny
    ? 0.105 * Math.abs(sin(roll)) + 0.074 * (1 - cos(roll)) ** 2
    : 0.16 * (1 - cos(roll)) - 0.04 * sin(PI * tip)
  b.base.position.z = -(bunny ? 0.14 : 0.32) * sin(roll)
  b.body.position.y = lerp(b.body.position.y, bunny ? 0.23 : 0.417, fold)
  b.body.rotation.z = lerp(b.body.rotation.z, -0.08, fold)
  b.head.rotation.x = lerp(b.head.rotation.x, -side * 0.07, tip)
  b.head.rotation.y = lerp(b.head.rotation.y, -side * (bunny ? 0.1 : 0.23), fold)
  b.head.rotation.z = lerp(b.head.rotation.z, bunny ? -0.28 : -0.38, fold)
  b.eyes.scale.y = lerp(b.eyes.scale.y, 0.05, smoothstep(fall, 0.01, 0.32))
  b.tail.rotation.z = lerp(b.tail.rotation.z, bunny ? 0.36 : 0.64, tail)
  if (!bunny) b.tail.rotation.y = lerp(b.tail.rotation.y, side * 0.02, fold)
  function bend(joint, pitch) {
    joint.rotation.z = lerp(joint.rotation.z, pitch, fold)
  }
  for (const s of [-1, 1]) {
    const ear = b['ear' + s].rotation
    ear.x = lerp(ear.x, s * 0.05, ears)
    ear.y = lerp(ear.y, 0, ears)
    ear.z = lerp(ear.z, (bunny ? 1.57 : 0.87) + s * side * 0.09, ears)
    bend(b['front' + s], (bunny ? 0.47 : 0.72) + s * side * 0.14)
    bend(b['back' + s], (bunny ? 0.13 : -0.28) + s * side * 0.08)
    bend(b['heel' + s], bunny ? 0.19 : 1.23)
    if (!bunny) bend(b['wrist' + s], -1.16)
  }
}

// time is an absolute animation clock in seconds. Pass linear fall progress from 0 to 1.
// Geometry and material are shared across the herd; rigs are independent.
export function makeAnimal(kind, variant = 0) {
  const key = kind + (variant % 4)
  const bunny = kind === 'rabbit'
  if (!models.has(key)) models.set(key, (bunny ? rabbit : fox)(variant % 4))
  const { mesh, joints } = models.get(key)
  const root = new THREE.Group()
  const skin = new THREE.SkinnedMesh(mesh, coat)
  root.add(skin)
  skin.castShadow = true
  skin.receiveShadow = true
  // Include the animated tail, ears and the top of a leap when frustum culling.
  skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), bunny ? 0.95 : 1.36)

  const bones = {}
  const skeleton = new THREE.Skeleton(
    joints.map(({ name, parent, pivot }) => {
      const bone = new THREE.Bone()
      bones[name] = bone
      bone.name = name
      bone.position.copy(pivot)
      if (parent) {
        bone.position.sub(joints.find((j) => j.name === parent).pivot)
        bones[parent].add(bone)
      } else {
        skin.add(bone)
      }
      return bone
    }),
  )
  skin.bind(skeleton)
  const motion = bunny ? rabbitMotion : foxMotion
  const offset = (variant * 1.618034) % 17
  function animate(time, pace = 0, graze = 0, fall = 0) {
    if (fall) {
      const gait = 1 - THREE.MathUtils.smoothstep(fall, 0, 0.32)
      pace *= gait
      graze *= gait
    } else if (bones.base.rotation.x) {
      bones.base.rotation.x = 0
      bones.base.position.z = 0
    }
    const t = time + offset
    const still = (1 - pace) * (1 - graze)
    motion(bones, t, pace, graze)
    bones.head.rotation.y = still * (0.154 * sin(t * 1.63) + 0.12 * cos(t * 2.38))
    bones.head.rotation.x = still * 0.061 * cos(t * 1.71)
    bones.head.rotation.z += graze * 0.036 * sin(12.9 * t)
    const blink = Math.max(0, cos(t * 1.76 + 1.5)) ** 160
    bones.eyes.scale.y = 1 - 0.95 * blink
    if (fall) fallMotion(bones, bunny, variant % 2 ? -1 : 1, fall)
  }
  // Keep the opaque shared coat for live animals. Only a fading animal needs
  // a material of its own, and that material can be reused on its next exit.
  let translucent
  function setOpacity(value) {
    if (value >= 1) {
      skin.material = coat
    } else {
      translucent ??= coat.clone()
      translucent.transparent = true
      translucent.opacity = value
      skin.material = translucent
    }
    skin.castShadow = value > 0.55
  }
  animate(0)
  return {
    root,
    animate,
    setOpacity,
    dispose() {
      skeleton.dispose()
      translucent?.dispose()
    },
  }
}
