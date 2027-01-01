import React, {useRef, useState} from 'react'
import {ImagePlus, Pencil, ArrowUpRight} from 'lucide-react'
import {maxPhotoBytes,maxSide,money,productGroups,productSizes} from './product-options'

function matchesType(file, bytes) {
  const magic = (...values) => values.every((v,i)=>bytes[i]===v)
  if (file.type === 'image/png') return magic(137,80,78,71,13,10,26,10)
  if (file.type === 'image/jpeg') return magic(255,216,255)
  if (file.type === 'image/webp') return magic(82,73,70,70) && String.fromCharCode(...bytes.slice(8,12))==='WEBP'
  return false
}

async function readPhoto(file) {
  if (!file.size || file.size>maxPhotoBytes) throw new Error('Choose an image up to 8 MB.')
  if (!matchesType(file,new Uint8Array(await file.slice(0,12).arrayBuffer()))) {
    throw new Error('Choose a PNG, JPEG or WebP photo.')
  }
  const bitmap = await createImageBitmap(file).catch(()=>null)
  if (!bitmap) throw new Error('This image could not be read. Choose a different photo.')
  try {
    const scale = Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height))
    const canvas = document.createElement('canvas')
    const width = canvas.width = Math.max(1,Math.round(bitmap.width*scale))
    const height = canvas.height = Math.max(1,Math.round(bitmap.height*scale))
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap,0,0,width,height)
    const pixels = ctx.getImageData(0,0,width,height).data
    let binary=''
    for (let i=0;i<pixels.length;i+=16384) binary+=String.fromCharCode(...pixels.subarray(i,i+16384))
    return {image:{width,height,rgba:btoa(binary)},preview:canvas.toDataURL('image/png')}
  } finally { bitmap.close() }
}

export function productBody(item,published) {
  return {name:item.name,description:item.description,price:(item.cents/100).toFixed(2),group:item.group,
    sizes:item.sizes,colors:item.colors,revision:item.revision,published}
}

export function ProductEditor({initial,save,busy,cancel}) {
  const [sizes,setSizes] = useState(initial.sizes || [])
  const [photo,setPhoto] = useState(null)
  const [reading,setReading] = useState(false)
  const [error,warn] = useState('')
  const sequence = useRef(0)
  const preview = photo?.preview || initial.front
  async function upload(event) {
    const file=event.target.files[0]
    if (!file) return
    const current=++sequence.current
    event.target.value=''
    setReading(true)
    setPhoto(null)
    warn('')
    try {
      const next=await readPhoto(file)
      if (sequence.current===current) setPhoto(next)
    } catch (err) {
      if (sequence.current===current) warn(err.message)
    } finally {
      if (sequence.current===current) setReading(false)
    }
  }
  function submit(event) {
    event.preventDefault()
    if (busy || reading || error) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    save({...data,id:initial.id,revision:initial.revision,colors:data.colors.split(',').map(c=>c.trim()),
      sizes:productSizes.filter(s=>sizes.includes(s)),image:photo?.image,
      published:initial.published || event.nativeEvent.submitter?.value==='publish'})
  }
  return <form className="product-form" onSubmit={submit}>
    <section className="edit-fields product-image">
      <h2>Product photo</h2>
      <label className="upload-zone">
        <input type="file" aria-label="Product image" accept="image/png,image/jpeg,image/webp" onChange={upload}/>
        {preview ? <img src={preview} alt="Product preview"/> : <ImagePlus size={34}/>}
        <span>{reading?'Preparing photo…':preview?'Replace photo':'Choose photo'}</span>
      </label>
      <p>PNG, JPEG or WebP up to 8 MB. A transparent background works best on the rail.</p>
      {error && <p role="alert">{error}</p>}
    </section>
    <section className="edit-fields product-data">
      <h2>Product details</h2>
      <label htmlFor="product-name">Product name</label>
      <input id="product-name" name="name" required maxLength={64} defaultValue={initial.name} placeholder="e.g. Everyday T-shirt"/>
      <div className="data-pair">
        <div><label htmlFor="price">Price (USD)</label>
          <input id="price" name="price" required type="number" inputMode="decimal" min="0.01" max="999999.99" step="0.01"
            placeholder="0.00" defaultValue={initial.id?(initial.cents/100).toFixed(2):''}/></div>
        <div><label htmlFor="category">Category</label>
          <select id="category" name="group" defaultValue={initial.group || 'Shirts'}>
            {productGroups.map(group=><option key={group}>{group}</option>)}
          </select></div>
      </div>
      <label htmlFor="product-description">Description</label>
      <textarea id="product-description" name="description" required maxLength={1000} rows={3} defaultValue={initial.description}
        placeholder="Describe the fabric, fit and care."/>
      <fieldset><legend>Available sizes</legend>
        <div className="variant-options">{productSizes.map(s=><button type="button" key={s} aria-pressed={sizes.includes(s)}
          onClick={()=>setSizes(sizes.includes(s)?sizes.filter(x=>x!==s):[...sizes,s])}>{s}</button>)}</div>
      </fieldset>
      <label htmlFor="colors">Colors</label>
      <input id="colors" name="colors" defaultValue={initial.colors?.join(', ')} placeholder="Ivory, Navy, Sage" required maxLength={406}/>
      <p>Separate color names with commas. The same photo applies to all colors.</p>
      <div className="product-actions">
        <button type="button" onClick={cancel} disabled={busy}>Cancel</button>
        {!initial.published && <button className="outline" value="draft" disabled={busy||reading||!!error||!preview||!sizes.length}>Save draft</button>}
        <button className="primary" value="publish" disabled={busy||reading||!!error||!preview||!sizes.length}>
          {initial.published?'Update product':'Publish product'}
        </button>
      </div>
    </section>
  </form>
}

export function ProductList({products,edit,save,busy}) {
  return <>
    <div className="summary-line">{products.length} added · {products.filter(p=>p.published).length} published</div>
    {!products.length && <section className="first-collection">
      <ImagePlus size={40}/><h2>Add your first product</h2>
      <p>Published pieces appear in New Arrivals and can be added to collections.</p>
    </section>}
    {products.map(item=><article key={item.id} className="collection-row product-row">
      <img src={item.front} alt=""/>
      <div>
        <small className={item.published?'live':''}>{item.published?'Published':'Draft'}</small>
        <h2>{item.name}</h2>
        <p>{money(item.cents)} · {item.sizes.join(', ')} · {item.colors.join(', ')}</p>
      </div>
      <div className="row-actions">
        {item.published && <a href={'/?product='+item.id}>View <ArrowUpRight size={15}/></a>}
        <button disabled={busy} onClick={()=>edit(item)}><Pencil size={14}/> Edit</button>
        <button className="outline" disabled={busy} onClick={()=>save({id:item.id,...productBody(item,!item.published)})}>
          {item.published?'Unpublish':'Publish'}
        </button>
      </div>
    </article>)}
  </>
}
