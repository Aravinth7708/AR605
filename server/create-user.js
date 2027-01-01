import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { openStore, createUser } from './store.js'

const [role, email] = process.argv.slice(2)
if (!email || !['admin','customer'].includes(role) || !process.stdin.isTTY) {
  console.error('Run npm run create-user -- <admin|customer> <email> in an interactive terminal.')
  process.exit(1)
}
const prompt = createInterface({
  input:process.stdin, terminal:true,
  output:new Writable({write(_chunk,_encoding,done) {done()}})
})
let db
try {
  process.stdout.write('Password (12–256 characters, input hidden): ')
  const password = await prompt.question('')
  process.stdout.write('\nRepeat password: ')
  const confirmation = await prompt.question('')
  if (password !== confirmation) throw new Error('Passwords must match.')
  db = openStore()
  await createUser(db,email,password,role)
  console.log('\nAccount created.')
} catch(error) {
  console.error('\n'+(error.errcode === 2067 ? 'That email already exists.' : error.message))
  process.exitCode = 1
} finally {
  prompt.close()
  db?.close()
}
