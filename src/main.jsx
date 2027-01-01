import React, {useState, useEffect, useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {Search, ShoppingBag, Heart, X, Menu, ArrowRight, ArrowLeft, Minus, Plus, Check, ChevronRight, Rotate3D, UserRound} from 'lucide-react'
import {pieces, pad, uploadedPiece, categories} from './catalog'
import {money} from './product-options'
import Rail, {Arrows} from './Rail'
import './style.css'
import './panels.css'
import './account.css'
import './products.css'
import {request} from './api'
import Account from './Account'

const serverMode = location.protocol !== 'file:'
const original = {id:0,title:'The Autumn Rail',items:pieces.map(p=>p.id)}

function useStored(key) {
  const [state, set] = useState(() => {
    try {
      const value = JSON.parse(localStorage.getItem('ar605.' + key))
      return Array.isArray(value) ? value : []
    }
    catch { return [] }
  })
  useEffect(() => {
    try { localStorage.setItem('ar605.' + key, JSON.stringify(state)) }
    catch { /* The bag also works in memory when storage is disabled. */ }
  }, [state, key])
  return [state, set]
}

function Logo() {
  return <span className="logo">AR605<span>FASHION</span></span>
}

function Filters({category, select, options=categories}) {
  return <div className="filters" role="group" aria-label="Filter by category">
    {options.map(c => <button key={c} aria-pressed={category === c} onClick={() => select(c)}>{c}</button>)}
  </div>
}

function Modal({panel, close, children}) {
  const ref = useRef()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className={panel} aria-label={panel} onCancel={e => {e.preventDefault(); close()}}
    onClick={e => { if(e.target === e.currentTarget) close() }}>
    <div className="modal-body">
      <button className="close round" onClick={close} aria-label="Close"><X size={20}/></button>
      {children}
    </div>
  </dialog>
}

function Piece({item, index, total, step, saved, toggle, add, title}) {
  const [back, flip] = useState(false)
  const [size, pick] = useState('')
  const [color, chooseColor] = useState(item.colors[0])
  const [error, warn] = useState(false)
  return <div className="piece-layout">
    <div className="photos">
      <div className="pager"><Arrows step={total > 1 && step}/><span>{pad(index+1)} / {pad(total)}</span></div>
      {item.back ? <><button className={'portrait' + (back ? ' reverse' : '')} onClick={() => flip(!back)} aria-label="Turn garment around">
        <img src={item.front} alt={item.name+' front'}/><img className="back" src={item.back} alt={item.name+' back'}/>
      </button>
      <div className="views"><button aria-pressed={!back} onClick={() => flip(false)}>Front</button>
        <Rotate3D size={16}/><button aria-pressed={back} onClick={() => flip(true)}>Back</button>
      </div></> : <div className="portrait"><img src={item.front} alt={item.name}/></div>}
    </div>
    <section className="details">
      <div className="eyebrow">{title}</div>
      <h2>{item.name}</h2>
      <div className="colorprice"><strong>{money(item.cents)}</strong><span>{item.swatch && <i style={{background:item.swatch}}/>}{color}</span></div>
      <p>{item.description}</p>
      {item.colors.length>1 && <div className="variant-options color-options" role="group" aria-label="Choose color">
        {item.colors.map(c=><button key={c} aria-pressed={c===color} onClick={()=>chooseColor(c)}>{c}</button>)}
      </div>}
      <div className="size-label">{error ? <span role="alert">Select a size to continue</span> : 'Choose a size'}</div>
      <div className="sizes">{item.sizes.map(s => <button key={s} aria-pressed={s===size}
        onClick={() => {pick(s); warn(false)}}>{s}</button>)}</div>
      {item.fabric && <dl>{[['Fabric', item.fabric],['Fit', item.fit],['Care', item.care]].map(([key,value])=>
        <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}
      <div className="actions">
        <button className="primary" onClick={() => size ? add(size,color) : warn(true)}>Add to bag <ShoppingBag size={18}/></button>
        <button className="round save" aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'} aria-pressed={saved} onClick={toggle}>
          <Heart size={20} fill={saved ? 'currentColor' : 'none'}/>
        </button>
      </div>
    </section>
  </div>
}

function Catalogue({mode, saved, toggle, inspect, category, filter, shop, query, setQuery, feed, visit, collection, rail, options, catalog, byId}) {
  const search = mode === 'search'
  const wishlist = mode === 'wishlist'
  const results = (search || wishlist ? catalog : rail).filter(p => wishlist ? saved.includes(p.id) : search
    ? [p.name,p.group,...p.colors,p.fabric,p.description].join(' ').toLowerCase().includes(query.trim().toLowerCase())
    : category === 'All' || p.group === category)
  return <section className="panel">
    <h2>{search ? 'Search' : wishlist ? 'Wishlist' : 'Collections'}</h2>
    {mode==='collections' && feed.length>0 && <div className="collection-list">
      {[...feed,original].map(c=><button key={c.id} onClick={()=>visit(c)} aria-pressed={collection.id===c.id}>
        <img src={byId.get(c.items[0]).front} alt=""/>
        <span>{c.title}<small>{c.items.length} {c.items.length===1?'piece':'pieces'}</small></span><ChevronRight size={18}/>
      </button>)}
    </div>}
    {search ? <label className="searchbox"><Search size={19}/><input type="search" autoFocus value={query} placeholder="Search by piece, color or fabric" aria-label="Search pieces" onChange={e=>setQuery(e.target.value)}/></label>
      : !wishlist && <Filters category={category} select={filter} options={options}/>}
    {results.length ? <div className="catalog">
      {results.map(item => <div key={item.id} className="card">
        <button onClick={() => inspect(item)}><div className="thumb"><img src={item.front} alt=""/></div>{item.name}<span>{money(item.cents)}</span></button>
        <button className="round" aria-label={saved.includes(item.id) ? 'Remove '+item.name+' from wishlist' : 'Save '+item.name+' to wishlist'} onClick={() => toggle(item.id)}>
          <Heart size={17} fill={saved.includes(item.id) ? 'currentColor' : 'none'}/>
        </button>
      </div>)}
    </div> : <div className="empty">
      {wishlist ? <><Heart/><h3>Your wishlist is empty</h3><p>Tap the heart on a piece to save it here.</p><button className="primary" onClick={shop}>Shop the rail</button></>
        : <><h3>No pieces found</h3><p>Try a different name, color or fabric.</p><button className="primary" onClick={()=>setQuery('')}>Clear search</button></>}
    </div>}
  </section>
}

function Bag({bag, update, show, mode, finish, shop, byId}) {
  const review = mode === 'checkout'
  const total = bag.reduce((sum, row) => sum + byId.get(row.id).cents * row.qty, 0)
  return <section className="panel bag-panel">
    {review && <button className="return" onClick={()=>show('bag')}><ArrowLeft size={16}/> Back to bag</button>}
    <h2>{review ? 'Review order' : 'Shopping bag'}</h2>
    {bag.length === 0 ? <div className="empty"><ShoppingBag/><h3>Your bag is empty</h3><button className="primary" onClick={shop}>Shop the rail</button></div> : <>
      <div className="bag-list">{bag.map(row => {
        const item = byId.get(row.id)
        return <article className="row" key={JSON.stringify([row.id,row.size,row.color])}>
          <img src={item.front} alt=""/>
          <div><h3>{item.name}</h3><p>{row.color || item.color} · Size {row.size}</p>
          {review ? <span>Qty {row.qty}</span> : <div className="quantity">
            <button aria-label="Decrease quantity" onClick={()=>update(row, -1)}><Minus size={14}/></button>{row.qty}
            <button aria-label="Increase quantity" onClick={()=>update(row, 1)}><Plus size={14}/></button>
          </div>}</div>
          <div>{money(item.cents*row.qty)}{!review && <button className="remove" onClick={()=>update(row,-row.qty)}>Remove</button>}</div>
        </article>
      })}</div>
      <div className="summary">
        <div><strong>{review ? 'Total' : 'Subtotal'}</strong><strong>{money(total)}</strong></div>
        {review && <p>This is a preview. No payment will be taken and no products will be shipped.</p>}
        <button className="primary" onClick={review ? finish : () => show('checkout')}>{review ? 'Complete demo order' : 'Checkout'}<ArrowRight size={17}/></button>
        {!review && <button className="continue" onClick={shop}>Continue shopping</button>}
      </div>
    </>}
  </section>
}

function App() {
  const [data, setData] = useState({collections:[],products:[]})
  const firstLoad = useRef(true)
  const uploaded = data.products.map(uploadedPiece)
  const catalog = [...uploaded,...pieces]
  const byId = new Map(catalog.map(item=>[item.id,item]))
  const arrivals = {id:-1,title:'New Arrivals',items:uploaded.map(item=>item.id),updated:uploaded[0]?.updated}
  const feed = data.collections.filter(c=>c.items.every(i=>byId.has(i)))
  if (uploaded.length) {
    if (!feed.length || arrivals.updated>feed[0].updated) feed.unshift(arrivals)
    else feed.push(arrivals)
  }
  const [session, setSession] = useState(undefined)
  const [active, setActive] = useState(null)
  const [chosenCategory, change] = useState('All')
  const [chosenId, select] = useState(null)
  const [panel, show] = useState('')
  const [saved, save] = useStored('wishlist')
  const [storedBag, setBag] = useStored('bag')
  const bag = storedBag.filter(row=>{
    const item = byId.get(row?.id)
    return item && item.sizes.includes(row.size) && item.colors.includes(row.color ?? item.color) &&
      Number.isSafeInteger(row.qty) && row.qty>0
  })
  const [origin, setOrigin] = useState('')
  const [query, setQuery] = useState('')
  useEffect(()=>{
    if (!serverMode) return
    let disposed = false, loading = false
    async function refresh() {
      if (loading) return
      loading = true
      try {
        const next = await request('catalog')
        if (disposed) return
        setData(next)
        if (firstLoad.current) {
          firstLoad.current=false
          const params = new URLSearchParams(location.search)
          const product = params.get('product')
          const latest = next.collections[0]
          const initial = next.products[0]?.updated > (latest?.updated ?? 0) ? -1 : latest?.id ?? 0
          if (next.products.some(p=>p.id===product)) {
            setActive(-1)
            select(product)
            show('product')
          } else setActive(id=>id ?? (params.has('collection') ? Number(params.get('collection')) : initial))
        }
        setSession(await request('session'))
      } catch { /* The original rail remains usable when the API is unavailable. */ }
      finally { loading = false }
    }
    refresh()
    const timer = setInterval(()=>{if (!document.hidden) refresh()},5000)
    window.addEventListener('focus',refresh)
    return ()=>{disposed=true;clearInterval(timer);window.removeEventListener('focus',refresh)}
  },[])
  const collection = feed.find(c=>c.id===active) || original
  const rail = collection.items.map(i=>byId.get(i))
  const options = categories.filter(c=>c==='All' || rail.some(p=>p.group===c))
  const category = options.includes(chosenCategory) ? chosenCategory : 'All'
  const list = rail.filter(p => category === 'All' || p.group === category)
  const id = list.some(p=>p.id===chosenId) ? chosenId : collection===original && category==='All' ? 4 : list[0].id
  const index = list.findIndex(p=>p.id===id)
  const selected = byId.get(id)
  const count = bag.reduce((sum,row)=>sum+row.qty,0)
  useEffect(()=>{
    if (panel==='product' && chosenId!==null && chosenId!==id) show('')
  },[panel,chosenId,id])
  function filter(c) {
    change(c)
    select(c === 'All' || selected.group === c ? id : rail.find(p=>p.group===c).id)
  }
  function visit(c) {
    shop()
    setActive(c.id)
    change('All')
    select(null)
    if (serverMode) history.replaceState(null,'','?collection='+c.id)
  }
  function choose(i) { select(list[i].id) }
  function step(n) { choose((index+n+list.length)%list.length) }
  function inspect(item) {
    setOrigin(panel)
    if(!rail.includes(item)) {
      const target = item.uploaded ? -1 : 0
      setActive(target)
      if (serverMode) history.replaceState(null,'','?collection='+target)
    }
    if(!list.includes(item)) change('All')
    select(item.id)
    show('product')
  }
  function toggle(i) { save(saved.includes(i) ? saved.filter(s=>s!==i) : [...saved,i]) }
  function update(row, delta) {
    setBag(items=>items.map(b=>b===row ? {...b,qty:b.qty+delta} : b).filter(b=>b.qty>0))
  }
  function add(size,color) {
    const row = bag.find(b=>b.id===id && b.size===size && (b.color ?? selected.color)===color)
    if(row) update(row,1)
    else setBag([...storedBag,{id,size,color,qty:1}])
    show('bag')
  }
  function shop() {setQuery('');show('')}
  function close() {
    if (panel === 'product' && origin) show(origin)
    else shop()
  }
  useEffect(()=>{
    function onKey(e) {
      if((panel && panel!=='product') || e.altKey || e.metaKey || e.ctrlKey) return
      if(e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        step(e.key === 'ArrowRight' ? 1 : -1)
      }
    }
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  })
  const nav = <><button onClick={()=>visit(original)}>Shop</button><button onClick={()=>show('collections')}>Collections</button><button onClick={()=>show('about')}>About</button></>
  const accountName = session?.role === 'admin' ? 'Admin dashboard' : session ? 'My account' : 'Sign in'
  const accountPath = session?.role === 'admin' ? '/admin' : session ? '/account' : '/login'
  return <>
    <header>
      <div className="mobile-left">
        <button aria-label="Open menu" onClick={()=>show('menu')}><Menu/></button>
        <button aria-label="Search" onClick={()=>show('search')}><Search/></button>
      </div>
      <button className="brand" aria-label="AR605 FASHION home" onClick={()=>visit(original)}><Logo/></button>
      <nav>{nav}</nav>
      <div className="tools">
        <button aria-label="Search" onClick={()=>show('search')}><Search/></button>
        {session!==undefined && <button className="account-button" aria-label={accountName} title={accountName} onClick={()=>location.assign(accountPath)}><UserRound/></button>}
        <button aria-label="Wishlist" onClick={()=>show('wishlist')}><Heart/>{saved.length>0 && <i/>}</button>
        <button aria-label={'Shopping bag, '+count+' items'} onClick={()=>show('bag')}><ShoppingBag/><span>{count}</span></button>
      </div>
    </header>
    <main>
      <section className={'intro'+(feed.length ? ' has-collections' : '')}>
        {feed.length>0 ? <button className="eyebrow view-collections" onClick={()=>show('collections')}>
          {feed[0].id===collection.id ? 'All collections' : 'Latest · '+feed[0].title}<ChevronRight size={15}/>
        </button> : <div className="eyebrow">Fall / Winter 2026</div>}
        {collection===original ? <h1>The <em>Autumn</em> Rail</h1> : <>
          <h1 className="custom-title">{collection.title}</h1>
          {collection.description && <p className="collection-copy">{collection.description}</p>}
        </>}
        <Filters category={category} select={filter} options={options}/>
      </section>
      <Rail list={list} index={index} choose={choose} step={step} open={()=>inspect(selected)}/>
    </main>
    {panel && <Modal key={panel} panel={panel} close={close}>
      {panel==='menu' && <div className="panel"><Logo/><nav>{nav}{session!==undefined && <button onClick={()=>location.assign(accountPath)}>{accountName}</button>}</nav></div>}
      {panel==='product' && <Piece key={id+':'+selected.revision} title={collection.title} item={selected} index={index} total={list.length} step={step} saved={saved.includes(id)} toggle={()=>toggle(id)} add={add}/>}
      {['collections','search','wishlist'].includes(panel) && <Catalogue mode={panel} saved={saved} toggle={toggle} inspect={inspect} category={category} filter={filter} shop={shop} query={query} setQuery={setQuery} feed={feed} visit={visit} collection={collection} rail={rail} options={options} catalog={catalog} byId={byId}/>}
      {['bag','checkout'].includes(panel) && <Bag bag={bag} byId={byId} update={update} show={show} mode={panel} shop={shop} finish={()=>{setBag([]);show('complete')}}/>}
      {panel==='complete' && <div className="panel empty"><Check/><h2>Demo complete</h2><p>No payment or real order was placed.</p><button className="primary" onClick={shop}>Back to the rail</button></div>}
      {panel==='about' && <section className="panel story"><Logo/><img src={pieces[4].front} alt="Rust cable knit"/><h2>The Autumn Rail</h2>
        <p>AR605 FASHION brings together nine pieces for cooler days, from a heavyweight tee to a textured merino knit.</p>
        <p>Drag the rail or use the arrow keys to browse. Press and hold the selected piece to see the back, or tap it for sizing and fabric details.</p>
        <button className="primary" onClick={shop}>Shop the rail <ChevronRight size={16}/></button></section>}
    </Modal>}
  </>
}

const accountPage = serverMode && ['/login','/account','/admin'].includes(location.pathname)
createRoot(document.getElementById('root')).render(accountPage ? <Account Logo={Logo}/> : <App/>)

