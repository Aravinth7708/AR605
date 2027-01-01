import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createServer } from 'vite'
import { createUser, openStore } from './store.js'

// This command has no access to the regular account database.
const directory = mkdtempSync(join(tmpdir(),'ar605-demo-'))
// Vite may terminate the process itself when its parent closes stdin.
const cleanup = () => rmSync(directory, {recursive:true,force:true})
process.once('exit',cleanup)
process.env.AR605_DATA_DIR = directory
process.env.AR605_DEMO = '1'
const password = randomBytes(18).toString('base64url')
const email = 'demo@example.test'
let server
try {
  const db = openStore(directory)
  try { await createUser(db,email,password,'admin') }
  finally { db.close() }
  server = await createServer()
  await server.listen()
  console.log('Temporary AR605 demo. Products, photos and collections disappear on shutdown.')
  console.log(server.resolvedUrls.local[0]+'login', '\nEmail:',email, '\nTemporary password:',password)
  await new Promise(resolve=>{
    process.once('SIGINT',resolve)
    process.once('SIGTERM',resolve)
    process.stdin.once('end',resolve)
    process.stdin.resume()
  })
} finally {
  process.stdin.pause()
  await server?.close()
  cleanup()
  process.off('exit',cleanup)
}
