import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {openStore} from './server/store.js'
import {api} from './server/api.js'

function localApi(server) {
  const db = openStore()
  server.middlewares.use(api(db))
  server.httpServer.once('close', () => db.close())
}

export default defineConfig({
  base: './',
  server: {host:'127.0.0.1', cors:false},
  preview: {host:'127.0.0.1', cors:false},
  plugins: [react(), {
    name:'ar605-local-api',
    configureServer:localApi,
    configurePreviewServer:localApi,
  }],
  build: {assetsInlineLimit: 0},
})
