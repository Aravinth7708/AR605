import { products, writeProduct, validItem, productBodyLimit, RequestError } from './products.js'
import { getUser, login, logout, lifetime, validLogin } from './store.js'

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

async function readBody(req, limit=8192) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new RequestError(415, 'Expected JSON.')
  if (Number(req.headers['content-length']) > limit) throw new RequestError(413,'Request too large.')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new RequestError(413, 'Request too large.')
    chunks.push(chunk)
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body
  } catch { /* Reject malformed requests below. */ }
  throw new RequestError(400, 'Invalid request.')
}

function collectionFields(db,{title, description = '', items, published}, userId) {
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 48 ||
      title.trim().toLowerCase() === 'the autumn rail' || typeof description !== 'string' ||
      description.length > 240 || /[\x00-\x1F]/.test(title) || typeof published !== 'boolean') {
    throw new RequestError(400, 'Enter a unique name up to 48 characters and a description up to 240 characters.')
  }
  if (!Array.isArray(items) || !items.length || new Set(items).size !== items.length ||
      !items.every(id => validItem(db,id,published))) {
    throw new RequestError(400, 'Choose valid pieces without duplicates. Publish all selected products before publishing a collection.')
  }
  return [title.trim(), description.trim(), JSON.stringify(items), Number(published), Date.now(), userId]
}

function decode(row) {
  return {...row, items:JSON.parse(row.items), published:!!row.published}
}
const columns = 'id,title,description,items,published,revision,updated'
const cookie = (token, age) => 'ar605_session='+token+'; HttpOnly; Path=/api; SameSite=Strict; Max-Age='+age

export function api(db) {
  const attempts = []
  return async function handle(req, res, next) {
    const path = req.url.split('?')[0]
    if (!path.startsWith('/api/')) return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const send = (status, data) => {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    try {
      const host = req.headers.host
      const port = req.socket.localPort
      if (!['127.0.0.1:'+port, 'localhost:'+port].includes(host)) throw new RequestError(403, 'Use the local server address.')
      const method = req.method
      if (method !== 'GET' && (req.headers.origin !== 'http://'+host || req.headers['x-ar605'] !== '1')) {
        throw new RequestError(403, 'Expected a same-origin request.')
      }
      const token = req.headers.cookie?.match(/(?:^|;\s*)ar605_session=([a-f0-9]{64})(?:;|$)/)?.[1] || ''
      if (path === '/api/products' && method === 'GET') return send(200,products(db))
      if ((path === '/api/collections' || path === '/api/catalog') && method === 'GET') {
        const rows = db.prepare('SELECT '+columns+' FROM collections WHERE published=1 ORDER BY updated DESC,id DESC').all()
        const collections = rows.map(decode)
        return send(200, path === '/api/catalog' ? {collections,products:products(db)} : collections)
      }
      if (path === '/api/login' && method === 'POST') {
        const {email,password} = await readBody(req)
        // This server only listens on loopback. Bound the total local password work.
        while (attempts.length && attempts[0] < Date.now()-60000) attempts.shift()
        if (attempts.length >= 10) throw new RequestError(429, 'Too many attempts. Try again in a minute.')
        attempts.push(Date.now())
        const result = validLogin(email,password) && await login(db,email,password,token)
        if (!result) throw new RequestError(401, 'Email or password is incorrect.')
        res.setHeader('Set-Cookie',cookie(result.token,lifetime))
        return send(200,result.user)
      }
      if (path === '/api/logout' && method === 'POST') {
        logout(db,token)
        res.setHeader('Set-Cookie',cookie('',0))
        return send(200,{ok:true})
      }
      const user = getUser(db,token)
      if (path === '/api/session' && method === 'GET') {
        return send(200,user ? {email:user.email,role:user.role,demo:process.env.AR605_DEMO==='1'} : null)
      }
      const photo = /^\/api\/products\/(p-[0-9a-f-]{36})\/image$/.exec(path)
      if (photo && method==='GET') {
        const row = db.prepare('SELECT photo FROM products WHERE id=? AND (published=1 OR ?=1)')
          .get(photo[1], Number(user?.role==='admin'))
        if (!row) throw new RequestError(404,'Not found.')
        res.setHeader('Content-Type','image/png')
        res.setHeader('Cross-Origin-Resource-Policy','same-origin')
        res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox")
        return res.end(row.photo)
      }
      const productMatch = /^\/api\/admin\/products(?:\/(p-[0-9a-f-]{36}))?$/.exec(path)
      const match = /^\/api\/admin\/collections(?:\/(\d+))?$/.exec(path)
      if (!match && !productMatch) throw new RequestError(404,'Not found.')
      if (!user) throw new RequestError(401,'Please sign in again.')
      if (user.role !== 'admin') throw new RequestError(403,'Administrator access required.')
      if (productMatch) {
        const productId = productMatch[1]
        if (!productId && method==='GET') return send(200,products(db,true))
        if (method !== (productId ? 'PUT' : 'POST')) throw new RequestError(405,'Method not allowed.')
        const data = await readBody(req,productBodyLimit)
        const result = transaction(db,()=>{
          if (getUser(db,token)?.role !== 'admin') throw new RequestError(401,'Please sign in again.')
          return writeProduct(db,productId,data,user.id)
        })
        return send(productId ? 200 : 201,result)
      }
      const id = match[1]
      if (!id && method === 'GET') {
        return send(200, db.prepare('SELECT '+columns+' FROM collections ORDER BY updated DESC,id DESC').all().map(decode))
      }
      if ((!id && method === 'POST') || (id && method === 'PUT')) {
        const data = await readBody(req)
        // A slow request must not commit after logout or a role change.
        if (getUser(db,token)?.role !== 'admin') throw new RequestError(401,'Please sign in again.')
        const result = transaction(db,()=>{
          const fields = collectionFields(db,data,user.id)
          if (id && !Number.isSafeInteger(data.revision)) throw new RequestError(400,'Missing revision.')
          const row = id
            ? db.prepare(`UPDATE collections SET title=?,description=?,items=?,published=?,updated=?,author=?,
                revision=revision+1 WHERE id=? AND revision=? RETURNING ${columns}`).get(...fields,id,data.revision)
            : db.prepare(`INSERT INTO collections(title,description,items,published,updated,author)
                VALUES(?,?,?,?,?,?) RETURNING ${columns}`).get(...fields)
          if (!row) throw new RequestError(409,'This collection changed. Reopen it to see the latest version.')
          return decode(row)
        })
        return send(id ? 200 : 201,result)
      }
      throw new RequestError(405,'Method not allowed.')
    } catch (error) {
      if (error instanceof RequestError) return send(error.status,{error:error.message})
      if (error.errcode === 2067) return send(409,{error:'That collection name is already in use.'})
      send(500,{error:'The server could not complete this request.'})
    }
  }
}
