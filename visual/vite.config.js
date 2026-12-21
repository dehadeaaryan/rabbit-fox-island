import { defineConfig } from 'vite'

export default defineConfig({
  // Keep scripts, fonts and the worker relative to the deployed project directory.
  base: './',
  build: {
    rollupOptions: {
      output: {
        // Cache the geometry library independently of scene and UI edits.
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          if (id.endsWith('/three/build/three.module.js')) return 'three-renderer'
        },
      },
    },
  },
})
