import { Color, Vector3, MathUtils } from 'three'

// Each frame pairs a direction toward the light with ocean tints and three
// lights. The last frame repeats noon to close the loop.
function key(at, direction, water, sunlight, hemisphere, front) {
  const [daylight, sunset, dawn] = water
  const [beam, power] = sunlight
  const [sky, bounce, ambient] = hemisphere
  const [fill, rim] = front
  return {
    at,
    direction: new Vector3(...direction).normalize(),
    daylight,
    sunset,
    dawn,
    beam: new Color(beam),
    power,
    sky: new Color(sky),
    bounce: new Color(bounce),
    ambient,
    fill: new Color(fill),
    rim,
  }
}

// prettier-ignore
const stops = [
  // Day fraction, direction, ocean [day, sunset, dawn], sun, hemisphere, fill
  key(0, [-12, 11, -7], [1, 0, 0], [0xffdfaa, 3.18], [0xfff9ed, 0xb8a08f, 1.36], [0xd1e7ff, 0.44]),
  key(0.14, [-11, 8.8, -8], [0.93, 0.17, 0], [0xffce87, 3.4], [0xffede0, 0xbe9271, 1.26], [0xffe4be, 0.51]),
  key(0.266, [-9.7, 5.8, -9.5], [0.32, 1, 0], [0xff9946, 4.22], [0xffbfbc, 0xab617a, 1.06], [0xffb185, 0.66]),
  key(0.35, [-8, 4.5, -10], [0.08, 0.42, 0], [0xff8289, 1.3], [0xada1ee, 0x814b91, 0.89], [0xb1bdff, 0.5]),
  key(0.51, [-3.6, 9.8, -12.5], [0, 0, 0], [0x91c4ff, 2.02], [0x7c9afa, 0x674894, 0.89], [0xb0caff, 0.69]),
  key(0.632, [-3.6, 9.4, -12.5], [0, 0, 0], [0x91c4ff, 2.02], [0x7c9afa, 0x674894, 0.89], [0xb0caff, 0.69]),
  key(0.71, [-3.4, 6.8, -12.9], [0.09, 0, 0.44], [0xe8b8ff, 1.65], [0xaba6ff, 0x7b5483, 0.92], [0xffb7bb, 0.43]),
  key(0.785, [-3.6, 6, -13], [0.33, 0, 1], [0xffbf73, 3.78], [0xffcdc0, 0x977586, 1.14], [0xffcbb4, 0.54]),
  key(0.906, [-7.9, 10.5, -11], [0.96, 0, 0.18], [0xffdf9a, 3.2], [0xfff8eb, 0xb8a08f, 1.34], [0xc9e5ff, 0.51]),
]
const noon = stops[0]
const midnight = stops[4]
stops.push({ ...noon, at: 1 })

function mix(out, a, b, t) {
  out.direction.lerpVectors(a.direction, b.direction, t).normalize()
  for (const prop of ['beam', 'sky', 'bounce', 'fill']) out[prop].lerpColors(a[prop], b[prop], t)
  for (const prop of ['daylight', 'sunset', 'dawn', 'power', 'ambient', 'rim']) {
    out[prop] = MathUtils.lerp(a[prop], b[prop], t)
  }
  return out
}

function sample(out, mode, phase) {
  if (mode === 'day') return mix(out, noon, noon, 0)
  if (mode === 'night') return mix(out, midnight, midnight, 0)
  const wrapped = phase - Math.floor(phase)
  const i = stops.findIndex((k) => k.at > wrapped)
  const a = stops[i - 1],
    b = stops[i]
  return mix(out, a, b, MathUtils.smoothstep(wrapped, a.at, b.at))
}

function state() {
  return mix(
    {
      direction: new Vector3(),
      beam: new Color(),
      sky: new Color(),
      bounce: new Color(),
      fill: new Color(),
    },
    noon,
    noon,
    0,
  )
}

export function createLighting() {
  const current = state(),
    start = state(),
    target = state()
  let mode = 'auto',
    blend = 1
  return {
    reset() {
      blend = 1
      return sample(current, mode, 0)
    },
    update(nextMode, phase, seconds) {
      if (mode !== nextMode) {
        mix(start, current, current, 0)
        mode = nextMode
        blend = 0
      }
      sample(target, mode, phase)
      // Only explicit mode changes animate on wall time while paused.
      blend = Math.min(1, blend + seconds / 1.1)
      return mix(current, start, target, MathUtils.smoothstep(blend, 0, 1))
    },
  }
}

export function phaseName(light) {
  if (light.sunset > 0.31) return 'Sunset'
  if (light.dawn > 0.31) return 'Dawn'
  return light.daylight < 0.2 ? 'Night' : 'Daylight'
}
