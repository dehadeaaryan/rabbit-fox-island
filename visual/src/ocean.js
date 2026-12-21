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
  uniform float sunset;
  uniform float dawn;
  uniform vec3 lightDir;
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
    vec3 facet = normalize(cross(dFdx(seaPoint), dFdy(seaPoint)));
    vec2 slopes = 0.18 * chop.rg + 0.11 * lace.ba + 0.07 * spray.rg;
    float distanceMix=smoothstep(7.0,19.0,d);
    facet = normalize(mix(facet, vec3(0.,1.,0.),distanceMix*0.87));
    vec3 normal = normalize(facet + vec3(slopes.x, 0.0, slopes.y)*(1.0+0.55*distanceMix));
    float shadow = 1.0 - smoothstep(-0.1, 0.24, beach(p + 1.08 * lightDir.xz));
    float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 3.0);
    float twilight = clamp(sunset + dawn, 0.0, 1.0);
    float sunlight = clamp(daylight + twilight, 0.0, 1.0);

    // The bright seabed shows through in the shallows. Distorted narrow
    // bands of light travel over it independently of the surface facets.
    vec3 water = mix(vec3(0.012, 0.53, 0.43), vec3(0.004, 0.24, 0.32),
                     smoothstep(0.0, 5.8, bank));
    water = mix(water, vec3(0.019, 0.116, 0.23), smoothstep(4.0, 16.0, bank));
    water *= 0.52 + 0.63 * dot(facet, lightDir) + 0.16 * swell.b + 0.14 * chop.b + seaPoint.y;
    float vein = abs(chop.b + 0.35 * lace.a + 0.42 * swell.g);
    float caustic = 1.0 - smoothstep(0.01, 0.09 + aa, vein);
    water += vec3(0.015, 0.095, 0.065) * caustic * (1.0 - smoothstep(0.5, 4.0, bank));
    water *= mix(vec3(0.07, 0.10, 0.22), vec3(1.0), daylight);

    // Reflect the changing horizon. Sunset washes the blue water with rose,
    // while the morning sky is a paler peach.
    vec3 sky = mix(vec3(0.05, 0.10, 0.23), vec3(0.39, 0.69, 0.86), daylight);
    vec3 horizon = mix(vec3(0.98, 0.24, 0.17), vec3(1.0, 0.55, 0.33), dawn);
    float facing = max(0.0, dot(reflect(-viewDir, normal), lightDir));
    sky = mix(sky, horizon * (0.53 + 0.47 * facing), twilight);
    water = mix(water, sky, 0.64 * fresnel + twilight * (0.08 + 0.12 * facing));
    water *= 1.0 - 0.34 * shadow;

    // Angular coordinates relative to the reflected sun or moon on a flat
    // sea. As the camera orbits, the disk tracks the actual light source.
    vec3 mirror = reflect(-lightDir, vec3(0.0, 1.0, 0.0));
    vec3 right = normalize(vec3(mirror.z, 0.0, -mirror.x) + vec3(0.00001, 0.0, 0.0));
    vec3 up = cross(mirror, right);
    vec2 offset = vec2(dot(viewDir, right), dot(viewDir, up));
    // Let the setting sun fade out before the moon emerges. Midday and
    // twilight get broad glints instead of a disk racing across the screen.
    float solar = smoothstep(0.42, 0.87, twilight);
    float lunar = 1.0 - smoothstep(0.04, 0.24, twilight + daylight);
    float visible = smoothstep(0.72, 0.95, dot(viewDir, mirror)) * max(solar,lunar);
    vec2 stripeUV = vec2(dot(p, right.xz) * 1.85, dot(p, mirror.xz) * 7.2);
    vec4 stripes = gust(stripeUV + vec2(0.15, -1.14) * t + 0.52 * chop.ra);
    vec2 broken = offset + vec2(0.006, 0.009) * stripes.rg + 0.003 * chop.rb;
    float radius = mix(0.0145, 0.015, sunlight);
    float feather = 0.001 + min(0.002, length(fwidth(viewDir)));
    float disk = 1.0 - smoothstep(radius - feather, radius + feather, length(broken));
    float halo = exp2(-230.0 * dot(offset, offset));

    // Reflected light is pulled toward the viewer by small tilting waves.
    // Sparse bands of glints break up the column. Roll off bright peaks
    // smoothly so they don't clip or flash as individual facets turn.
    float width = 0.016 + 0.12 * max(offset.y, 0.0);
    float across = (broken.x + 0.023 * chop.g) / width;
    float along = broken.y * (broken.y > 0.0 ? 6.2 : 24.0);
    float trail = exp2(-across * across - along * along);
    float bands = smoothstep(0.02, 0.28, stripes.b + 0.3 * stripes.r + 0.22 * chop.b);
    float alignment = clamp(dot(normal, normalize(viewDir + lightDir)), 0.0, 1.0);
    float shine = 0.23 * pow(alignment, 48.0) + 1.32 * pow(alignment, 395.0);
    shine *= mix(0.27, 1.0, sunlight);
    shine += visible * (0.28 * halo + trail * (0.09 + 1.15 * bands));
    vec3 glint = mix(vec3(0.58, 0.76, 1.0), vec3(1.0, 0.52, 0.17), sunlight);
    glint = mix(glint, horizon, twilight);
    vec3 bounce = 1.0 - exp2(-1.65 * shine * glint * (1.0 - shadow));
    water += (1.0 - water) * bounce;
    vec3 core = mix(vec3(0.82, 0.91, 1.0), vec3(1.0, 0.91, 0.53), sunlight);
    water = mix(water, core, visible * disk * (0.7 + 0.29 * bands) * (1.0 - shadow));

    // Breaking water at the rocks and a second, interrupted trail of foam.
    float surge = 0.58 + 0.145 * sin(1.9 * t + 5.0 * swell.b + uv.x);
    float surf = d + 0.37 * swell.g + 0.29 * chop.b + 0.18 * lace.r + 0.15 * spray.a;
    float foam = 1.0 - smoothstep(surge - aa, surge + 0.045 + aa, surf);
    float bubbles = 1.0 - smoothstep(0.02, 0.09 + aa, abs(lace.g + 0.48 * spray.b));
    foam += 0.74 * bubbles * (1.0 - smoothstep(surge, surge + 0.41, surf));
    float fringe = 1.0 - smoothstep(0.005, 0.045 + aa, abs(surf - surge - 0.45 - swell.r));
    foam += fringe * smoothstep(-0.07, 0.37, chop.r + 0.45 * lace.b);
    vec3 white = mix(vec3(0.10, 0.18, 0.32), vec3(0.89, 1.0, 0.98), daylight);
    white = mix(white, mix(vec3(0.74, 0.43, 0.34), vec3(0.81, 0.62, 0.53), dawn), twilight);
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
    sunset: { value: 0 },
    dawn: { value: 0 },
    lightDir: { value: new THREE.Vector3(-12, 11, -7).normalize() },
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
    update(time, { daylight, sunset, dawn }, direction) {
      uniforms.elapsed.value = time
      uniforms.daylight.value = daylight
      uniforms.sunset.value = sunset
      uniforms.dawn.value = dawn
      uniforms.lightDir.value.copy(direction)
    },
  }
}
