import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

const repositoryBase = (process.env.VITE_BASE_PATH || '').replace(/^\/+|\/+$/g, '')
const base = repositoryBase ? `/${repositoryBase}/` : '/'

function versionServiceWorker() {
  return {
    name: 'version-service-worker',
    apply: 'build',
    async writeBundle(outputOptions) {
      const outputDirectory = resolve(outputOptions.dir || 'dist')
      const serviceWorkerPath = resolve(outputDirectory, 'sw.js')
      const files = []

      async function collectFiles(directory) {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const filePath = resolve(directory, entry.name)
          if (entry.isDirectory()) {
            await collectFiles(filePath)
          } else if (entry.isFile() && filePath !== serviceWorkerPath) {
            files.push(filePath)
          }
        }
      }

      await collectFiles(outputDirectory)
      files.sort()

      const hash = createHash('sha256')
      for (const filePath of files) {
        hash.update(relative(outputDirectory, filePath).replace(/\\/g, '/'))
        hash.update(await readFile(filePath))
      }

      const serviceWorker = await readFile(serviceWorkerPath, 'utf8')
      const cacheName = `deutschdrill-shell-${hash.digest('hex').slice(0, 12)}`
      const versionedWorker = serviceWorker.replace(
        /const CACHE_NAME = 'deutschdrill-shell-[^']+'/,
        `const CACHE_NAME = '${cacheName}'`,
      )
      if (versionedWorker === serviceWorker) {
        throw new Error('Could not set the build-specific service worker cache name.')
      }
      await writeFile(serviceWorkerPath, versionedWorker)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [vue(), vueDevTools(), versionServiceWorker()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
