import { simulateRange, finishDay } from './ecosystem.js'

// Only one day is in flight. All workers finish before the snapshot is replaced.
export function createPool() {
  const workers = []
  const count = Math.min(4, navigator.hardwareConcurrency || 2)
  function close() {
    for (const worker of workers) worker.terminate()
    workers.length = 0
  }
  try {
    for (let i = 0; i < count; i++) {
      workers.push(new Worker(new URL('./cell-worker.js', import.meta.url), { type: 'module' }))
    }
  } catch {
    close()
  }

  return {
    get size() {
      return workers.length
    },
    async advance(world) {
      let parts
      if (workers.length) {
        try {
          parts = await Promise.all(
            workers.map(
              (worker, i) =>
                new Promise((resolve, reject) => {
                  worker.onmessage = (event) => resolve(event.data)
                  worker.onerror = worker.onmessageerror = reject
                  worker.postMessage({
                    world,
                    start: Math.floor((i * 64) / count),
                    end: Math.floor(((i + 1) * 64) / count),
                  })
                }),
            ),
          )
        } catch {
          close()
        }
      }
      parts ??= [simulateRange(world)]
      return { world: finishDay(world, parts), rows: parts.flatMap((p) => p.rows) }
    },
    close,
  }
}
