import { simulateRange } from './ecosystem.js'

self.onmessage = ({ data: { world, start, end } }) => {
  self.postMessage(simulateRange(world, start, end))
}
