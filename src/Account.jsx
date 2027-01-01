import React, {useEffect, useState} from 'react'
import {ArrowLeft, Check, Eye, EyeOff, LogOut, Plus, Pencil, ArrowUpRight} from 'lucide-react'
import {pieces,uploadedPiece} from './catalog'
import {ProductEditor,ProductList} from './ProductEditor'
import {request} from './api'

function Login() {
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      const user = await request('login','POST',Object.fromEntries(form))
      location.replace(user.role === 'admin' ? '/admin' : '/account')
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return <section className="login-layout">
    <div className="login-art" aria-hidden="true">
      <img src={pieces[4].front} alt=""/>
      <div className="eyebrow">The Autumn Rail</div>
    </div>
    <form onSubmit={submit} className="login-form">
      <div className="eyebrow">AR605 Fashion</div>
      <h1>Welcome <em>back</em></h1>
      <p>Sign in to your account.</p>
      <label htmlFor="email">Email address</label>
      <input id="email" name="email" type="email" autoComplete="username" maxLength={254} required/>
      <label htmlFor="password">Password</label>
      <div className="password-box">
        <input id="password" name="password" type={visible?'text':'password'} autoComplete="current-password" maxLength={256} required/>
        <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>
          {visible ? <EyeOff size={19}/> : <Eye size={19}/>}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
      <a href="/" className="quiet-link">Continue as a guest</a>
    </form>
  </section>
}

function Editor({initial, cancel, save, busy, catalog}) {
  const [form, set] = useState(initial)
  const update = fields => set(old=>({...old,...fields}))
  function toggle(id) {
    update({items:form.items.includes(id) ? form.items.filter(i=>i!==id) : [...form.items,id]})
  }
  return <form className="edit-layout" onSubmit={event=>{
    event.preventDefault()
    const draft = event.nativeEvent.submitter?.value === 'draft'
    save({...form,published:!draft})
  }}>
    <div className="edit-fields">
      <h2>Collection details</h2>
      <label htmlFor="title">Collection name</label>
      <input id="title" required maxLength={48} placeholder="e.g. Weekend layers" value={form.title}
        onChange={e=>update({title:e.target.value})}/>
      <label htmlFor="description">Description <small>Optional</small></label>
      <textarea id="description" maxLength={240} rows={4} value={form.description}
        placeholder="Introduce this collection to shoppers." onChange={e=>update({description:e.target.value})}/>
      <div className="edit-buttons">
        <button className="primary" value="publish" disabled={busy || !form.items.length}>
          {initial.published ? 'Update collection' : 'Publish collection'}
        </button>
        {!initial.published && <button className="outline" value="draft" disabled={busy || !form.items.length}>Save draft</button>}
        <button type="button" onClick={cancel} disabled={busy}>Cancel</button>
      </div>
    </div>
    <section className="picker">
      <h2>Select pieces <small aria-live="polite">{form.items.length} of {catalog.length}</small></h2>
      <p>Choose at least one piece. The first selection opens the rail.</p>
      <div className="pick-grid">
        {catalog.map(p=><button key={p.id} type="button" aria-pressed={form.items.includes(p.id)} onClick={()=>toggle(p.id)}>
          <span className="pick-photo"><img src={p.front} alt=""/>
            <i>{form.items.includes(p.id) && <Check size={15}/>}</i>
          </span>
          {p.name}{p.published===false && ' (draft)'}
        </button>)}
      </div>
    </section>
  </form>
}

function Dashboard() {
  const [rows, setRows] = useState([])
  const [products,setProducts] = useState([])
  const [productMode, setProductMode] = useState(false)
  const catalog = [...products,...pieces]
  const [editor, edit] = useState(null)
  const [busy, setBusy] = useState(true)
  const [message, notify] = useState('')
  const [error, warn] = useState('')
  function failed(err) {
    if (err.status===401) return location.replace('/login')
    if (err.status===403) return location.replace('/account')
    warn(err.message)
  }
  async function load() {
    setBusy(true)
    try {
      const [collections,items]=await Promise.all([request('admin/collections'),request('admin/products')])
      setRows(collections)
      setProducts(items.map(uploadedPiece))
    }
    catch (err) { failed(err) }
    finally { setBusy(false) }
  }
  useEffect(()=>{load()},[])
  function open(row, mode=productMode) {
    setProductMode(mode)
    edit(row)
    notify('')
    warn('')
    window.scrollTo(0,0)
  }
  async function save(row) {
    setBusy(true)
    warn('')
    notify('')
    try {
      const endpoint = productMode ? 'admin/products' : 'admin/collections'
      const next = row.id
        ? await request(endpoint+'/'+row.id,'PUT',row)
        : await request(endpoint,'POST',row)
      if (productMode) setProducts(current=>[uploadedPiece(next),...current.filter(r=>r.id!==next.id)])
      else setRows(current=>[next,...current.filter(r=>r.id!==next.id)])
      open(null)
      notify((next.title || next.name) + (next.published ? ' is on the storefront.' : ' is saved as a draft.'))
    } catch(err) {
      failed(err)
      window.scrollTo(0,0)
      if(err.status===409) await load()
    } finally { setBusy(false) }
  }
  const live = rows.filter(r=>r.published).length
  return <section className="studio">
    {!editor && <div className="studio-tabs">
      <button aria-pressed={!productMode} onClick={()=>open(null,false)}>Collections</button>
      <button aria-pressed={productMode} onClick={()=>open(null,true)}>Products</button>
    </div>}
    <div className="studio-heading">
      <div><div className="eyebrow">Admin dashboard</div>
        <h1>{editor ? (editor.id ? 'Edit ' : 'New ')+(productMode?'product':'collection') : productMode?'Products':'Collections'}</h1>
      </div>
      {!editor && <div className="studio-actions">
        <button className={productMode?'primary':'outline'} disabled={busy} onClick={()=>open({},true)}>
          <Plus size={18}/> New product
        </button>
        <button className={productMode?'outline':'primary'} disabled={busy} onClick={()=>open({title:'',description:'',items:[],published:false},false)}>
          <Plus size={18}/> New collection
        </button>
      </div>}
    </div>
    {error && <p role="alert">{error}</p>}
    {message && <p className="notice" role="status"><Check size={16}/>{message}</p>}
    {productMode ? (editor ? <ProductEditor initial={editor} cancel={()=>open(null)} save={save} busy={busy}/> :
      <ProductList products={products} edit={open} save={save} busy={busy}/>) :
      editor ? <Editor initial={editor} catalog={catalog} cancel={()=>open(null)} save={save} busy={busy}/> : <>
      <div className="summary-line">{live} published <span>·</span> {rows.length-live} {rows.length-live===1?'draft':'drafts'} <span>·</span> {catalog.length} catalog pieces</div>
      {!rows.length && <section className="first-collection">
        <div>{[2,4,7].map(id=><img key={id} alt="" src={pieces[id].front}/>)}</div>
        <h2>{busy ? 'Loading…' : 'Curate your first collection'}</h2>
        <p>The Autumn Rail stays available as the original collection.</p>
      </section>}
      {rows.map(row=><article key={row.id} className="collection-row">
        <img src={catalog.find(p=>p.id===row.items[0])?.front} alt=""/>
        <div>
          <small className={row.published ? 'live' : ''}>{row.published?'Published':'Draft'}</small>
          <h2>{row.title}</h2>
          <p>{row.items.length} {row.items.length===1?'piece':'pieces'} · Updated {new Date(row.updated).toLocaleDateString()}</p>
        </div>
        <div className="row-actions">
          {row.published && <a href={'/?collection='+row.id}>View <ArrowUpRight size={15}/></a>}
          <button disabled={busy} onClick={()=>open(row)}><Pencil size={14}/> Edit</button>
          <button className="outline" disabled={busy} onClick={()=>save({...row,published:!row.published})}>{row.published?'Unpublish':'Publish'}</button>
        </div>
      </article>)}
    </>}
  </section>
}

export default function Account({Logo}) {
  const [user, setUser] = useState(undefined)
  const [error, warn] = useState('')
  useEffect(()=>{
    let active = true
    async function check() {
      try {
        const current = await request('session')
        if (!active) return
        const page = !current ? '/login' : current.role==='admin' ? '/admin' : '/account'
        if (location.pathname !== page) return location.replace(page)
        setUser(current)
        warn('')
      } catch (err) {if (active) warn(err.message)}
    }
    check()
    const timer = setInterval(check,30000)
    window.addEventListener('pageshow',check)
    window.addEventListener('focus',check)
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('pageshow',check);window.removeEventListener('focus',check)}
  },[])
  async function signOut() {
    try { await request('logout','POST'); location.replace('/login') }
    catch(err) { warn(err.message) }
  }
  return <div className="account">
    <header>
      <a href="/" aria-label="AR605 FASHION home"><Logo/></a>
      <a href="/"><ArrowLeft size={16}/> Storefront</a>
      {user && <button onClick={signOut}>Sign out <LogOut size={16}/></button>}
    </header>
    {user?.demo && <div className="demo-note">Temporary demo · Products, photos and collections are discarded on shutdown.</div>}
    {error && <p role="alert">{error}</p>}
    {user === undefined ? (!error && <p role="status">Checking session…</p>) :
      !user ? <Login/> : user.role==='admin' ? <Dashboard/> :
        <section className="studio"><div className="eyebrow">My account</div><h1>Welcome back</h1>
          <p>Signed in as {user.email}</p><a className="primary" href="/">Shop the rail</a></section>}
  </div>
}
