import * as THREE from 'three'

function randomStream(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Small irregular facets near the beach, stretching to the horizon in the
// distance. The regular index topology keeps the entire sea in one draw call.
function waterSurface() {
  const n = 80
  const stride = 2 * n + 1
  const vertices = []
  const indices = []
  function coordinate(i) {
    const extra = Math.max(0, Math.abs(i) - 51)
    return i * 0.27 + Math.sign(i) * (Math.pow(1.213, extra) - 1) * 1.15
  }
  const random = randomStream(7405)
  const jitter = () => (random() - 0.5) * 0.12
  for (let z = -n; z <= n; z++) {
    for (let x = -n; x <= n; x++) {
      const a = vertices.length / 3
      vertices.push(coordinate(x) + jitter(), 0, coordinate(z) + jitter())
      if (x === n || z === n || (Math.abs(x) < 24 && Math.abs(z) < 24)) continue
      const b = a + 1,
        c = a + stride,
        d = c + 1
      if (random() < 0.5) indices.push(a, c, b, b, c, d)
      else indices.push(a, c, d, a, d, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  return geometry
}

// Four independent noise fields. GPU filtering averages out fine ripples
// when zoomed out instead of making the water twinkle at subpixel scales.
function windMap() {
  const side = 128
  const data = new Uint8Array(side * side * 4)
  const random = randomStream(913)
  for (let i = 0; i < data.length; ++i) data[i] = random() * 256
  const map = new THREE.DataTexture(data, side, side)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const vertexShader = /* glsl */ `
  uniform float elapsed;
  varying vec3 seaPoint;

  void main() {
    vec2 p = position.xz;
    float t = elapsed;
    float h = 0.043 * sin(dot(p, vec2(1.11, 2.46)) - t * 1.24)
            + 0.029 * sin(dot(p, vec2(2.95,-0.95)) + t * 1.57)
            + 0.016 * sin(dot(p, vec2(2.77, 5.81)) - t * 2.15)
            + 0.009 * sin(dot(p, vec2(7.73, 1.94)) - t * 2.61);
    seaPoint = vec3(p.x, h, p.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(seaPoint, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D wind;
  uniform float elapsed;
  uniform float daylight;
  varying vec3 seaPoint;

  // Signed distance to the rounded 16 x 16 island, in scene units.
  float beach(vec2 p) {
    vec2 q = abs(p) - 7.2;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.8;
  }
  vec4 gust(vec2 uv) {
    return texture2D(wind, uv / 128.0) - 0.5;
  }

  void main() {
    vec2 p = seaPoint.xz;
    vec2 uv = mat2(0.8, 0.6, -0.6, 0.8) * p;
    float t = elapsed;
    vec4 swell = gust(uv * 0.64 + vec2(-0.06, -0.15) * t);
    vec4 chop = gust(uv * vec2(1.65, 3.3) + swell.rg + vec2(0.11, -0.58) * t);
    vec4 lace = gust((p + 0.15 * chop.ba) * 6.85 + vec2(-0.45, 0.26) * t);
    vec4 spray = gust(uv * vec2(8.35, 16.4) + lace.gr - vec2(0.43, 0.93) * t);
    float aa = max(0.006, 0.5 * length(fwidth(p)));
    float d = beach(p);
    float bank = d + 1.8 * swell.a + 0.55 * chop.b;
    vec3 viewDir = normalize(cameraPosition - seaPoint);
    vec3 sun = normalize(vec3(-12.0, 10.5, -7.0));
    vec3 facet = normalize(cross(dFdx(seaPoint), dFdy(seaPoint)));
    vec2 slopes = 0.18 * chop.rg + 0.11 * lace.ba + 0.07 * spray.rg;
    float distanceMix=smoothstep(7.0,19.0,d);
    facet = normalize(mix(facet, vec3(0.,1.,0.),distanceMix*0.87));
    vec3 normal = normalize(facet + vec3(slopes.x, 0.0, slopes.y)*(1.0+0.55*distanceMix));
    float shadow = 1.0 - smoothstep(-0.1, 0.24, beach(p + 1.08 * sun.xz));
    float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 3.0);

    // The bright seabed shows through in the shallows. Distorted narrow
    // bands of light travel over it independently of the surface facets.
    vec3 water = mix(vec3(0.012, 0.53, 0.43), vec3(0.004, 0.24, 0.32),
                     smoothstep(0.0, 5.8, bank));
    water = mix(water, vec3(0.019, 0.116, 0.23), smoothstep(4.0, 16.0, bank));
    water *= 0.52 + 0.63 * dot(facet, sun) + 0.16 * swell.b + 0.14 * chop.b + seaPoint.y;
    float vein = abs(chop.b + 0.35 * lace.a + 0.42 * swell.g);
    float caustic = 1.0 - smoothstep(0.01, 0.09 + aa, vein);
    water += vec3(0.015, 0.095, 0.065) * caustic * (1.0 - smoothstep(0.5, 4.0, bank));
    water = mix(water, vec3(0.39, 0.69, 0.86), 0.64 * fresnel);
    water *= (1.0 - 0.34 * shadow) * mix(vec3(0.1, 0.135, 0.25), vec3(1.0), daylight);

    // A broad warm reflection with broken highlights on individual crests.
    vec3 halfVector = normalize(viewDir + sun);
    float alignment = max(0.0, dot(normal, halfVector));
    float shine = 0.29 * pow(alignment, 48.0) + 2.35 * pow(alignment, 660.0);
    vec3 glint = mix(vec3(0.18, 0.32, 0.56), vec3(1.0, 0.53, 0.18), daylight);
    water += shine * glint * (1.0 - shadow);

    // Breaking water at the rocks and a second, interrupted trail of foam.
    float surge = 0.58 + 0.145 * sin(1.9 * t + 5.0 * swell.b + uv.x);
    float surf = d + 0.37 * swell.g + 0.29 * chop.b + 0.18 * lace.r + 0.15 * spray.a;
    float foam = 1.0 - smoothstep(surge - aa, surge + 0.045 + aa, surf);
    float bubbles = 1.0 - smoothstep(0.02, 0.09 + aa, abs(lace.g + 0.48 * spray.b));
    foam += 0.74 * bubbles * (1.0 - smoothstep(surge, surge + 0.41, surf));
    float fringe = 1.0 - smoothstep(0.005, 0.045 + aa, abs(surf - surge - 0.45 - swell.r));
    foam += fringe * smoothstep(-0.07, 0.37, chop.r + 0.45 * lace.b);
    vec3 white = mix(vec3(0.12, 0.24, 0.37), vec3(0.89, 1.0, 0.98), daylight);
    water = mix(water, white, clamp(foam, 0.0, 1.0) * (0.91 + 0.21 * spray.r - 0.15 * shadow));
    gl_FragColor = vec4(water, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function makeOcean() {
  const uniforms = {
    elapsed: { value: 0 },
    daylight: { value: 1 },
    wind: { value: windMap() },
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader })
  material.addEventListener('dispose', () => uniforms.wind.value.dispose())
  const mesh = new THREE.Mesh(waterSurface(), material)
  mesh.name = 'Ocean'
  // Draw behind opaque land so the island masks the fragment shader.
  mesh.renderOrder = 1
  return {
    mesh,
    update(time, daylight) {
      uniforms.elapsed.value = time
      uniforms.daylight.value = daylight
    },
  }
}
