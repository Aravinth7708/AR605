import {entries} from './entries.js'
import {productGroups} from './product-options.js'
const images = import.meta.glob('./garments/*.webp', {eager: true, import: 'default'})
export const categories = ['All', ...productGroups]
export const sizes = ['XS', 'S', 'M', 'L', 'XL']

export const pieces = entries.map(([name, group, price, color, swatch, fabric, fit, description], id) => ({
  id, name, group, price, color, swatch, fabric, fit, description,
  cents:price*100,sizes,colors:[color],
  care: id === 4 ? 'Cold hand wash, dry flat' : 'Machine wash cold',
  front: images['./garments/' + id + '-front.webp'],
  side: images['./garments/' + id + '-side.webp'],
  back: images['./garments/' + id + '-back.webp'],
  length: [.84, .89, .96, .91, .93, .96, .89, .87, .94][id],
}))

export const pad = n => String(n).padStart(2, '0')

export function uploadedPiece(row) {
  const front = row.front+'?v='+row.revision
  return {...row,front,side:front,length:.9,uploaded:true}
}
