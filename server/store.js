import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
export const lifetime = 8 * 60 * 60
const digest = token => createHash('sha256').update(token).digest('hex')
const random = () => randomBytes(32).toString('hex')
const hash = (password, salt) => derive(password, salt, 64, {N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024})

export function openStore(directory = process.env.AR605_DATA_DIR || join(homedir(), '.ar605-local')) {
  // Keep secrets and drafts outside Vite's file-serving root, including dist.
  const path = resolve(directory)
  const rel = relative(process.cwd(), path)
  if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/'))) {
    throw new Error('Choose an AR605_DATA_DIR outside the web project.')
  }
  mkdirSync(path, {recursive:true, mode:0o700})
  const db = new DatabaseSync(join(path, 'store.sqlite'))
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, password_hash BLOB NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','customer'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE COLLATE NOCASE, description TEXT NOT NULL,
      items TEXT NOT NULL, published INTEGER NOT NULL CHECK(published IN (0,1)),
      revision INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL,
      author INTEGER NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK(price_cents BETWEEN 1 AND 99999999),
      category TEXT NOT NULL, sizes TEXT NOT NULL, colors TEXT NOT NULL, photo BLOB NOT NULL,
      published INTEGER NOT NULL CHECK(published IN (0,1)),
      revision INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL,
      author INTEGER NOT NULL REFERENCES users(id)
    );
  `)
  return db
}

export function validLogin(email, password) {
  return typeof email === 'string' && email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
    && typeof password === 'string' && password.length >= 12 && password.length <= 256
}

// Account provisioning is a local operator action. No HTTP endpoint accepts a role.
export async function createUser(db, email, password, role) {
  if (!validLogin(email, password) || !['admin','customer'].includes(role)) {
    throw new Error('Use a valid email, a 12–256 character password and the role admin or customer.')
  }
  const salt = random()
  const key = await hash(password, salt)
  db.prepare('INSERT INTO users(email,salt,password_hash,role) VALUES(?,?,?,?)')
    .run(email.toLowerCase(), salt, key, role)
}

export async function login(db, email, password, previous) {
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase())
  const key = await hash(password, user?.salt ?? random())
  if (!timingSafeEqual(key, user?.password_hash ?? Buffer.alloc(64)) || !user) return null
  const token = random()
  db.prepare('DELETE FROM sessions WHERE digest=? OR expires<=?').run(digest(previous), Date.now())
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), user.id, Date.now()+lifetime*1000)
  return {token, user:{email:user.email, role:user.role}}
}

export function getUser(db, token) {
  if (!token) return null
  return db.prepare(`SELECT users.id,email,role FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE digest=? AND expires>?`).get(digest(token), Date.now()) ?? null
}

export function logout(db, token) {
  db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token))
}
