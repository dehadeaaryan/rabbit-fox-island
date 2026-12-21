import './style.css'
import {
  createElement,
  ChartNoAxesCombined,
  CircleHelp,
  ChevronDown,
  X,
  Grid2X2,
  Sun,
  Moon,
  SunMoon,
  Sunrise,
  Sunset,
  Plus,
  Minus,
  Scan,
  Pause,
  Play,
  StepForward,
  RotateCcw,
  Maximize,
  Minimize,
} from 'lucide'
import { createWorld } from './ecosystem.js'
import { createPool } from './parallel.js'
import { sampleCounts } from './sampling.js'
import { makeIsland } from './island.js'
import { createLighting, phaseName } from './lighting.js'

const icons = {
  ChartNoAxesCombined,
  CircleHelp,
  ChevronDown,
  X,
  Grid2X2,
  Sun,
  Plus,
  Minus,
  Scan,
  Pause,
  StepForward,
  RotateCcw,
  Maximize,
}
const $ = (id) => document.getElementById(id)
const all = (query) => document.querySelectorAll(query)
const icon = (el, symbol) => el.replaceChildren(createElement(symbol, { 'aria-hidden': 'true' }))
const label = (el, text) => {
  el.title = text
  el.setAttribute('aria-label', text)
}
const num = (value) => value.toLocaleString('en-US')
const percent = (value) => Math.round(value * 100) + '%'
const scenarioNames = ['Uniform start', 'Opposite corners', 'Rabbits only']
const secondsPerDay = 8
let world,
  rows,
  stats,
  sample,
  scale = 'proportional',
  speed = 1,
  playing = true,
  elapsed = 0,
  pending = false,
  solarPhase = 0,
  light = 1,
  grid = false
let selected = -1,
  openPanel = null,
  history = [],
  noticeTimer,
  stopped = false
const pool = createPool()
const lighting = createLighting()
for (const el of all('[data-icon]'))
  el.append(createElement(icons[el.dataset.icon], { 'aria-hidden': 'true' }))

let island
try {
  island = makeIsland($('island'), select)
} catch (error) {
  $('loading').textContent =
    'The island needs WebGL 2. Enable hardware acceleration in your browser and reload.'
  throw error
}
function notify(message, sticky = false) {
  clearTimeout(noticeTimer)
  $('notice').textContent = message
  $('notice').hidden = false
  if (!sticky) noticeTimer = setTimeout(() => ($('notice').hidden = true), 2200)
}

const toggles = { history: 'chart', choices: 'scenario', help: 'info' }
function panel(id) {
  const next = id === openPanel ? null : id
  for (const el of all('.panel')) el.hidden = el.id !== next
  for (const [key, toggle] of Object.entries(toggles))
    $(toggle).setAttribute('aria-expanded', key === next)
  if (next !== 'square') {
    selected = -1
    island.select(-1)
  }
  openPanel = next
  if (next === 'history') drawHistory()
  if (next === 'help')
    $('workers').textContent = pool.size
      ? 'The simulation splits the 8 × 8 island across ' +
        pool.size +
        ' parallel web workers. They combine migration results once per day.'
      : 'This browser is using the serial simulation.'
}
function select(index) {
  if (index < 0) {
    panel(null)
    return
  }
  if (openPanel !== 'square') panel('square')
  selected = index
  island.select(index)
  updateLocal()
}
for (const [id, button] of Object.entries(toggles)) $(button).onclick = () => panel(id)
for (const button of all('.close')) button.onclick = () => panel(null)

function updateLocal() {
  if (selected < 0) return
  const c = world.cells[selected],
    r = rows?.[selected]
  $('squareTitle').textContent =
    'Square ' + String.fromCharCode(65 + (selected % 8)) + (Math.floor(selected / 8) + 1)
  $('localRabbits').textContent = num(c.rabbits)
  $('localFoxes').textContent = num(c.foxes)
  $('localGrowth').textContent = percent(c.vegetation)
  $('events').textContent = r
    ? 'Last day · ' + num(r.eaten) + ' caught, ' + num(r.rabbitBirths + r.foxBirths) + ' born.'
    : 'Starting population'
}

function changeScale(mode) {
  if (mode === scale) return
  scale = mode
  for (const button of all('[data-scale]')) {
    button.setAttribute('aria-pressed', button.dataset.scale === mode)
  }
  sample = sampleCounts(world.cells, scale === 'proportional')
  island.resample(world, sample, !playing)
  if (openPanel === 'history') drawScale()
  else if (!stopped) notify(mode === 'proportional' ? 'Proportional scale' : 'Balanced scale')
}
for (const button of all('[data-scale]')) button.onclick = () => changeScale(button.dataset.scale)

function drawScale() {
  $('shownRabbits').textContent = sample.rabbits
  $('shownFoxes').textContent = sample.foxes
  const groups = []
  if (sample.rabbits) groups.push('1 rabbit ≈ ' + num(Math.round(stats.rabbits / sample.rabbits)))
  if (sample.foxes) groups.push('1 fox ≈ ' + num(Math.round(stats.foxes / sample.foxes)))
  $('scaleNote').textContent = groups.length
    ? groups.join('   ·   ') +
      (scale === 'proportional'
        ? '. Counts follow the population ratio, rounded to whole animals.'
        : '. Each species scales separately so small groups stay visible.')
    : 'Both populations are extinct.'
}

function drawHistory() {
  drawScale()
  const first = history[0].day,
    last = world.day
  $('interval').textContent =
    last === 0
      ? 'The first day is underway.'
      : 'Days elapsed ' + num(first) + '–' + num(last) + ' · one point per day'
  const charts = []
  for (const [key, caption, color] of [
    ['rabbits', 'Rabbits', '#97734c'],
    ['foxes', 'Foxes', '#d96a25'],
    ['vegetation', 'Vegetation', '#58833c'],
  ]) {
    const max = key === 'vegetation' ? 1 : Math.max(1, ...history.map((h) => h[key]))
    const points = history.map((h, i) => [
      (i * 290) / Math.max(history.length - 1, 1),
      46 - (42 * h[key]) / max,
    ])
    const [x, y] = points.at(-1)
    const chart = document.createElement('section')
    const value = key === 'vegetation' ? percent(stats[key]) : num(stats[key])
    chart.innerHTML = `<span>${caption}</span><b>${value}</b>
      <svg viewBox="0 0 290 50" preserveAspectRatio="none" role="img" aria-label="${caption} history, zero to ${key === 'vegetation' ? '100%' : num(max)}">
        <polygon points="0,50 ${points.join(' ')} ${x},50" fill="${color}" fill-opacity=".11"/>
        <polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="2"/>
        <circle cx="${x}" cy="${y}" r="3" fill="${color}"/>
      </svg>`
    charts.push(chart)
  }
  $('plots').replaceChildren(...charts)
  $('changes').textContent = rows
    ? 'Last day · ' +
      num(stats.eaten) +
      ' rabbits caught, ' +
      num(stats.born) +
      ' births and ' +
      num(stats.deaths) +
      ' other deaths.'
    : 'Each graph has its own scale.'
}

function displayWorld() {
  stats = { day: world.day, rabbits: 0, foxes: 0, vegetation: 0, born: 0, eaten: 0, deaths: 0 }
  for (const c of world.cells) {
    stats.rabbits += c.rabbits
    stats.foxes += c.foxes
    stats.vegetation += c.vegetation / 64
  }
  if (rows) {
    for (const r of rows) {
      stats.born += r.rabbitBirths + r.foxBirths
      stats.eaten += r.eaten
      stats.deaths += r.rabbitDeaths + r.foxDeaths
    }
  }
  history.push(stats)
  if (history.length > 360) history.shift()
  $('rabbits').textContent = num(stats.rabbits)
  $('foxes').textContent = num(stats.foxes)
  $('growth').textContent = percent(stats.vegetation)
  const displayedDay = Math.min(world.day + 1, 36000)
  $('day').textContent = 'Day ' + num(displayedDay)
  $('year').textContent = 'Year ' + num(Math.ceil(displayedDay / 360))
  sample = sampleCounts(world.cells, scale === 'proportional')
  island.setWorld(world, rows, sample)
  updateLocal()
  if (openPanel === 'history') drawHistory()
}

function playback(on) {
  playing = on
  icon($('play'), on ? Pause : stopped ? RotateCcw : Play)
  label($('play'), on ? 'Pause (Space)' : stopped ? 'Run again' : 'Play (Space)')
}
function restart(scenario) {
  world = createWorld(scenario)
  rows = null
  history = []
  elapsed = 0
  solarPhase = 0
  lighting.reset()
  stopped = false
  $('notice').hidden = true
  $('step').disabled = false
  panel(null)
  $('caseLabel').textContent = 'Case ' + scenario + ' · ' + scenarioNames[scenario - 1]
  for (const el of all('[data-case]'))
    el.setAttribute('aria-pressed', Number(el.dataset.case) === scenario)
  playback(true)
  displayWorld()
}

async function advance(single = false) {
  if (pending || stopped) return
  pending = true
  const previous = world
  try {
    const result = await pool.advance(previous)
    // A scenario change, restart or pause can occur while workers are running.
    if (previous !== world || (!single && !playing)) return
    world = result.world
    rows = result.rows
    displayWorld()
    if (single) {
      // Show the completed step even when the animation clock is paused.
      island.settle()
    }
    if (stats.rabbits + stats.foxes === 0 || world.day === 36000) {
      if (world.day === 36000) island.settle()
      stopped = true
      $('step').disabled = true
      playback(false)
      notify(
        world.day === 36000
          ? '100 years complete. Restart to run again.'
          : 'Both populations are extinct. Restart to run again.',
        true,
      )
    } else if (stats.born) notify(num(stats.born) + ' animals born')
  } finally {
    pending = false
  }
}

for (const el of all('[data-case]')) el.onclick = () => restart(Number(el.dataset.case))
for (const el of all('[data-speed]'))
  el.onclick = () => {
    speed = Number(el.dataset.speed)
    for (const b of all('[data-speed]')) b.setAttribute('aria-pressed', b === el)
  }
$('restart').onclick = () => restart(world.scenario)
$('play').onclick = () => (stopped ? restart(world.scenario) : playback(!playing))
$('step').onclick = () => {
  playback(false)
  elapsed = 0
  advance(true)
}
$('plus').onclick = () => island.zoom(0.8)
$('minus').onclick = () => island.zoom(1.25)
$('home').onclick = () => island.resetView()
$('grid').onclick = () => {
  grid = !grid
  island.toggleGrid(grid)
  $('grid').setAttribute('aria-pressed', grid)
}
const modes = ['Daylight', 'Day and night cycle', 'Moonlight']
const lightModes = ['day', 'auto', 'night']
function setLight(mode) {
  light = mode
  icon($('light'), [Sun, SunMoon, Moon][mode])
  label($('light'), modes[mode] + ' · Switch to ' + modes[(mode + 1) % 3].toLowerCase())
}
$('light').onclick = () => {
  setLight((light + 1) % 3)
  notify(modes[light])
}
$('full').hidden = !document.fullscreenEnabled
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notify('Full screen is unavailable here.')
  }
}
document.onfullscreenchange = () => {
  icon($('full'), document.fullscreenElement ? Minimize : Maximize)
  label($('full'), document.fullscreenElement ? 'Exit full screen' : 'Full screen')
}
window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
  if (event.key === 'Escape') panel(null)
  if (event.key.toLowerCase() === 'g') $('grid').click()
  if (event.key.toLowerCase() === 'r')
    changeScale(scale === 'proportional' ? 'balanced' : 'proportional')
  if (event.code === 'Space' && !event.target.matches('button:focus-visible')) {
    event.preventDefault()
    $('play').click()
  }
})

const skyIcons = { Daylight: Sun, Sunset, Night: Moon, Dawn: Sunrise }
let previous = 0,
  skyLabel
function frame(now) {
  const seconds = Math.min(0.25, (now - previous) / 1000)
  previous = now
  const running = playing && !document.hidden
  if (running) {
    // Keep the light on an eight-second loop even at 20× to avoid flashing.
    solarPhase = (solarPhase + seconds / secondsPerDay) % 1
    elapsed += seconds * speed
    if (elapsed >= secondsPerDay && !pending) {
      elapsed -= secondsPerDay
      advance()
    }
  }
  const phase = elapsed / secondsPerDay
  const illumination = lighting.update(lightModes[light], solarPhase, seconds)
  const nextLabel = phaseName(illumination)
  if (nextLabel !== skyLabel) {
    skyLabel = nextLabel
    icon($('clock'), skyIcons[skyLabel])
    $('clock').dataset.sky = skyLabel
    $('skyLabel').textContent = skyLabel
  }
  $('clock').style.setProperty('--progress', (phase * 100).toFixed(2) + '%')
  // Let the last animal finish falling without running another day.
  const exitTime = stopped && !document.hidden && !stats.rabbits && !stats.foxes ? seconds : 0
  island.render(
    running ? Math.min(0.12, seconds * Math.pow(speed, 0.46)) : 0,
    illumination,
    exitTime,
  )
  $('loading').hidden = true
  requestAnimationFrame(frame)
}
setLight(1)
restart(1)
requestAnimationFrame((now) => {
  previous = now
  frame(now)
})
