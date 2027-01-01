import { randomUUID } from 'node:crypto'
import { crc32, deflateSync } from 'node:zlib'
import { entries } from '../src/entries.js'
import { maxSide, productGroups, productSizes } from '../src/product-options.js'

export class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

export const productBodyLimit = Math.ceil(maxSide * maxSide * 4 / 3) * 4 + 16384

function chunk(type, data) {
  const result = Buffer.alloc(12 + data.length)
  result.writeUInt32BE(data.length)
  result.write(type,4,'ascii')
  data.copy(result,8)
  result.writeUInt32BE(crc32(result.subarray(4,-4)),result.length-4)
  return result
}

// Accept only a bounded raster. The browser never sends the original file.
// Generate the entire PNG here, with no caller-supplied chunks, paths or metadata.
function encodePhoto(image) {
  const {width,height,rgba} = image || {}
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width > maxSide || height > maxSide ||
      typeof rgba !== 'string' || rgba.length !== 4*Math.ceil(width*height*4/3)) {
    throw new RequestError(400,'Choose a valid product photo.')
  }
  const pixels = Buffer.from(rgba,'base64')
  if (pixels.length !== width*height*4 || pixels.toString('base64') !== rgba) {
    throw new RequestError(400,'The photo data is invalid.')
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width,0)
  header.writeUInt32BE(height,4)
  header[8] = 8
  header[9] = 6 // RGBA
  const stride = width*4
  const scanlines = Buffer.alloc(height*(stride+1))
  for (let y=0; y<height; y++) {
    // The initial zero byte of each row means no PNG filter.
    pixels.copy(scanlines, y*(stride+1)+1, y*stride, (y+1)*stride)
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'), chunk('IHDR',header),
    chunk('IDAT',deflateSync(scanlines,{level:3})),chunk('IEND',Buffer.alloc(0))])
}

const fields = 'id,name,description,price_cents AS cents,category AS "group",sizes,colors,published,revision,updated'
function product(row) {
  return {...row,published:Boolean(row.published),sizes:JSON.parse(row.sizes),colors:JSON.parse(row.colors),
    front:'/api/products/'+row.id+'/image'}
}
export function products(db, admin=false) {
  return db.prepare('SELECT '+fields+' FROM products '+(admin?'':'WHERE published=1 ')+
    'ORDER BY updated DESC,rowid DESC').all().map(product)
}

export function validItem(db,id,published) {
  if (Number.isInteger(id)) return id >= 0 && id < entries.length
  if (typeof id !== 'string') return false
  const row = db.prepare('SELECT published FROM products WHERE id=?').get(id)
  return !!row && (!published || !!row.published)
}

function text(value, limit, field) {
  if (typeof value !== 'string' || !value.trim() || value.length>limit || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)) {
    throw new RequestError(400,'Enter '+field+' (up to '+limit+' characters).')
  }
  return value.trim()
}

function validate(data) {
  const {price,group,sizes,colors,published} = data
  const name = text(data.name,64,'a product name')
  const description = text(data.description,1000,'a description')
  if (typeof price !== 'string' || !/^\d{1,6}(?:\.\d{1,2})?$/.test(price)) throw new RequestError(400,'Enter a valid USD price with up to two decimal places.')
  const [whole,fraction=''] = price.split('.')
  const cents = Number(whole)*100 + Number(fraction.padEnd(2,'0'))
  if (!cents) throw new RequestError(400,'The price must be positive.')
  if (!productGroups.includes(group) || typeof published !== 'boolean') throw new RequestError(400,'Choose a valid category and publication status.')
  if (!Array.isArray(sizes) || sizes.length<1 || sizes.length>productSizes.length ||
      !sizes.every(size=>productSizes.includes(size)) || new Set(sizes).size!==sizes.length) {
    throw new RequestError(400,'Choose at least one size without duplicates.')
  }
  if (!Array.isArray(colors) || colors.length<1 || colors.length>12) throw new RequestError(400,'Enter 1–12 colors.')
  const labels = colors.map(c=>text(c,32,'a color'))
  if (new Set(labels.map(c=>c.toLowerCase())).size!==labels.length || labels.some(c=>/[,\n\r]/.test(c))) {
    throw new RequestError(400,'Enter separate, unique color names.')
  }
  return [name,description,cents,group,JSON.stringify(sizes),JSON.stringify(labels),Number(published)]
}

export function writeProduct(db,id,data,userId) {
  const values = validate(data)
  const photo = id && data.image===undefined ? null : encodePhoto(data.image)
  if (!id) {
    const row=db.prepare(`INSERT INTO products
      (id,name,description,price_cents,category,sizes,colors,published,photo,updated,author)
      VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING ${fields}`)
      .get('p-'+randomUUID(),...values,photo,Date.now(),userId)
    return product(row)
  }
  if (!Number.isSafeInteger(data.revision)) throw new RequestError(400,'Missing revision.')
  if (!data.published && db.prepare(`SELECT 1 FROM collections c,json_each(c.items) item
      WHERE c.published=1 AND item.value=? LIMIT 1`).get(id)) {
    throw new RequestError(409,'Remove this product from published collections or unpublish those collections first.')
  }
  const row = db.prepare(`UPDATE products SET name=?,description=?,price_cents=?,category=?,sizes=?,colors=?,
    published=?,photo=COALESCE(?,photo),updated=?,author=?,revision=revision+1
    WHERE id=? AND revision=? RETURNING ${fields}`).get(...values,photo,Date.now(),userId,id,data.revision)
  if (!row) throw new RequestError(409,'The product changed. Reopen it to see the latest version.')
  return product(row)
}
