import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomBytes } from 'node:crypto'
import { build, preview, createServer } from 'vite'
import { chromium } from 'playwright'
import { createUser, openStore } from '../server/store.js'
import { standalone } from './standalone.mjs'
import { checkProducts } from './products.mjs'

const temporary = mkdtempSync(join(tmpdir(), 'ar605-check-'))
const directory = join(temporary,'database')
const outDir = join(temporary,'site')
process.env.AR605_DATA_DIR = directory
const admin = {email:'editor@example.test',password:randomBytes(20).toString('hex')}
const customer = {email:'shopper@example.test',password:randomBytes(20).toString('hex')}
const draft = {title:'Test winter layers',description:'Two pieces for cooler days.',items:[5,3],published:false}
const errors = []
let server, url, browser
const options = {logLevel:'error',build:{outDir},preview:{port:0},server:{port:0}}
async function start() {
  server = await preview(options)
  url = 'http://127.0.0.1:'+server.httpServer.address().port
}
async function demoCheck() {
  // Run the demo in its own temp root and keep the dummy password in memory.
  const child = spawn(process.execPath,['server/demo.js'],{
    env:{...process.env,TEMP:temporary,TMP:temporary,TMPDIR:temporary},windowsHide:true,timeout:15000
  })
  const exited = once(child,'exit')
  let output=''
  child.stderr.pipe(process.stderr)
  try {
    for await (const chunk of child.stdout) {
      output += chunk
      const match = output.match(/Temporary password: (\S+)\r?\n/)
      if (!match) continue
      url = output.match(/http:\/\/127\.0\.0\.1:\d+/)[0]
      const result = await call('login',200,{body:{email:'demo@example.test',password:match[1]}})
      assert.equal(result.data.role,'admin')
      assert.equal((await call('session',200,{cookie:result.cookie})).data.demo,true)
      child.stdin.end()
      break
    }
    assert.ok(url)
    assert.equal((await exited)[0],0)
    assert.ok(!readdirSync(temporary).some(name=>name.startsWith('ar605-demo-')))
    console.log('PASS temporary demo account and cleanup')
  } finally { if (child.exitCode === null) child.kill() }
}
async function call(path,status,{body,cookie='',method=body?'POST':'GET',origin=url}={}) {
  const response = await fetch(url+'/api/'+path,{
    method, headers:{'Content-Type':'application/json','X-AR605':'1',cookie,origin},
    body:body && JSON.stringify(body)
  })
  const data = await response.json()
  assert.equal(response.status,status,path+' returned '+response.status+' '+(data?.error || ''))
  return {data, cookie:response.headers.get('set-cookie')?.split(';')[0],headers:response.headers}
}
const endpoint='admin/collections'
async function permissions() {
  await call(endpoint,401)
  await call(endpoint,401,{body:{...draft,role:'admin'}})
  await call(endpoint,401,{body:draft,cookie:'ar605_session='+'0'.repeat(64)})
  await call('login',401,{body:{...admin,password:customer.password}})
  await call('login',403,{body:admin,origin:'https://other.example.test'})
  const ordinary = await call('login',200,{body:{...customer,role:'admin'}})
  assert.equal(ordinary.data.role,'customer')
  await call(endpoint,403,{cookie:ordinary.cookie})
  await call(endpoint,403,{cookie:ordinary.cookie,body:draft})
  const {cookie,headers} = await call('login',200,{body:admin})
  assert.match(headers.get('set-cookie'),/HttpOnly.*SameSite=Strict/)
  await call(endpoint,403,{cookie,body:draft,origin:'https://other.example.test'})
  for (const items of [[],[0,0],[-1],[200],['1']]) {
    await call(endpoint,400,{cookie,body:{...draft,items}})
  }
  await call(endpoint,400,{cookie,body:{...draft,title:' '}})
  const {data:created} = await call(endpoint,201,{cookie,body:draft})
  assert.deepEqual((await call('collections',200)).data,[])
  await call(endpoint,409,{cookie,body:draft})
  const path = endpoint+'/'+created.id
  const publish = {body:{...created,published:true},method:'PUT'}
  await call(path,401,publish)
  await call(path,403,{...publish,cookie:ordinary.cookie})
  const {data:live} = await call(path,200,{...publish,cookie})
  await call(path,409,{...publish,cookie})
  assert.equal((await call('collections',200)).data[0].title,draft.title)
  await call('logout',200,{cookie,body:{}})
  await call(endpoint,401,{cookie})
  await call(path,401,{...publish,cookie})
  await server.close()
  await start()
  assert.deepEqual((await call('collections',200)).data,[live])
  const session = await call('login',200,{body:admin})
  await call(path,200,{method:'PUT',cookie:session.cookie,body:{...live,published:false}})
  const db = openStore(directory)
  try {
    const stored = db.prepare('SELECT password_hash FROM users').get()
    assert.notEqual(Buffer.from(stored.password_hash).toString(),admin.password)
    db.exec('UPDATE sessions SET expires=0')
  } finally {db.close()}
  await call(endpoint,401,{cookie:session.cookie})
  assert.deepEqual((await call('collections',200)).data,[])
  console.log('PASS authentication, permissions, validation, drafts, conflicts, logout, expiration and SQLite restart')
}
async function page(width,height) {
  const p=await browser.newPage({viewport:{width,height},hasTouch:width<800,reducedMotion:'reduce'})
  p.setDefaultTimeout(9000)
  p.on('pageerror',err=>errors.push(err.message))
  return p
}
const button=(p,name)=>p.getByRole('button',{name,exact:true}).last()
const click=(p,name)=>button(p,name).click()
async function capture(p,name) {
  if (process.env.AR605_SCREENSHOTS === '1') {
    await p.evaluate(()=>document.fonts.ready)
    await p.screenshot({path:'qa/'+name+'.png',fullPage:true})
  }
}
async function fits(p) {
  await p.evaluate(()=>document.fonts.ready)
  await p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))))
  const [content,width] = await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth])
  assert.equal(content,width,'Horizontal overflow at '+width+' on '+p.url())
}
async function signIn(p, account) {
  await p.getByLabel('Email address').fill(account.email)
  await p.getByLabel('Password',{exact:true}).fill(account.password)
  await click(p,'Sign in')
}
async function publishing() {
  const editor=await page(1280,850)
  const visitor=await page(390,844)
  await visitor.goto(url)
  await visitor.locator('.caption h2').waitFor()
  await click(visitor,'Open menu')
  await click(visitor,'Sign in')
  await signIn(visitor,customer)
  await visitor.waitForURL(url+'/account')
  await visitor.goto(url+'/admin')
  await visitor.waitForURL(url+'/account')
  await click(visitor,'Sign out')
  await visitor.waitForURL(url+'/login')
  await fits(visitor)
  await visitor.goto(url)
  await editor.goto(url+'/admin')
  await editor.waitForURL(url+'/login')
  await button(editor,'Sign in').waitFor()
  await capture(editor,'login')
  await signIn(editor,admin)
  await editor.waitForURL(url+'/admin')
  await click(editor,'New collection')
  await editor.getByLabel('Collection name').fill('Studio test edit')
  await editor.getByLabel('Description',{exact:false}).fill('A soft layer for an evening walk.')
  await click(editor,'Oxford Shirt')
  await capture(editor,'editor')
  await click(editor,'Save draft')
  const row=editor.locator('.collection-row').filter({hasText:'Studio test edit'})
  await row.getByText('Draft',{exact:true}).waitFor()
  assert.equal((await call('collections',200)).data.length,0)
  await click(row,'Publish')
  await row.getByText('Published',{exact:true}).waitFor()
  await visitor.getByText(/Latest · Studio test edit/).waitFor()
  await click(visitor,'Open menu')
  await click(visitor,'Collections')
  await visitor.locator('.collection-list button').filter({hasText:'Studio test edit'}).click()
  await visitor.getByRole('heading',{name:'Studio test edit'}).waitFor()
  await fits(visitor)
  await capture(visitor,'storefront')
  assert.equal(await visitor.locator('.hanger').count(),1)
  const box=await visitor.locator('.chosen').boundingBox()
  assert.ok(Math.abs(box.x+box.width/2-195)<2)
  await click(visitor,'View details')
  await visitor.locator('dialog').getByText('Studio test edit').waitFor()
  await click(visitor,'M')
  await click(visitor,'Add to bag')
  await click(visitor,'Continue shopping')
  await editor.setViewportSize({width:360,height:720})
  await fits(editor)
  await capture(editor,'dashboard')
  await click(row,'Edit')
  await fits(editor)
  await editor.getByLabel('Collection name').fill('Studio test revised')
  await click(editor,'Fleece Hoodie')
  await click(editor,'Update collection')
  const updated=editor.locator('.collection-row').filter({hasText:'Studio test revised'})
  await updated.waitFor()
  await visitor.reload()
  await visitor.getByRole('heading',{name:'Studio test revised'}).waitFor()
  assert.equal(await visitor.locator('.hanger').count(),2)
  await click(visitor,'Knitwear')
  assert.equal(await visitor.locator('.caption h2').textContent(),'Fleece Hoodie')
  await click(updated,'Unpublish')
  await updated.getByText('Draft',{exact:true}).waitFor()
  await visitor.getByRole('heading',{name:'The Autumn Rail'}).waitFor()
  await click(editor,'Sign out')
  await editor.waitForURL(url+'/login')
  await editor.goto(url+'/admin')
  await editor.waitForURL(url+'/login')
  await editor.close()
  await visitor.close()
  console.log('PASS two browser contexts, login redirects, dashboard, storefront refresh, edits, unpublish and mobile layout')
}
async function storefront() {
  const offline=join(temporary,'offline.html')
  await standalone(offline)
  const p=await page(1440,900)
  await p.goto(pathToFileURL(offline).href)
  await p.locator('.chosen').waitFor()
  assert.equal(await p.locator('.account-button').count(),0)
  for (const [width,height] of [[320,568],[360,640],[375,667],[390,844],[412,915],[540,720],[600,900],[744,1133],[768,1024],[820,1180],[834,1194],[1024,768],[1180,820],[1280,720],[1366,768],[1440,900],[1536,864],[1920,1080],[2560,1440],[667,375],[844,390],[915,412]]) {
    await p.setViewportSize({width,height})
    await fits(p)
    assert.ok(await p.evaluate(()=>[...document.images].every(img=>img.naturalWidth>0)))
  }
  await p.setViewportSize({width:1280,height:800})
  await click(p,'Next piece')
  assert.equal(await p.locator('.caption h2').textContent(),'Fleece Hoodie')
  await click(p,'View details')
  await click(p,'Back')
  await p.locator('.portrait.reverse').waitFor()
  await click(p,'Front')
  await click(p,'Add to bag')
  await p.getByRole('alert').waitFor()
  await click(p,'M')
  await click(p,'Save to wishlist')
  await click(p,'Add to bag')
  await click(p,'Increase quantity')
  assert.equal(await p.locator('.summary strong').last().textContent(),'$420')
  await p.reload()
  await click(p,'Shopping bag, 2 items')
  await click(p,'Decrease quantity')
  await click(p,'Checkout')
  await click(p,'Complete demo order')
  await click(p,'Back to the rail')
  await click(p,'Wishlist')
  await click(p,'Remove Fleece Hoodie from wishlist')
  await click(p,'Shop the rail')
  await click(p,'Search')
  await p.getByRole('searchbox').fill('blue')
  await click(p,'Oxford Shirt $180')
  await click(p,'Close')
  await click(p,'Close')
  await click(p,'AR605 FASHION home')
  await p.close()
  console.log('PASS offline preview, 22 viewport sizes, image loading, rail, product, bag, checkout, wishlist and search')
}

try {
  await demoCheck()
  const db = openStore(directory)
  try {
    await createUser(db,admin.email,admin.password,'admin')
    await createUser(db,customer.email,customer.password,'customer')
  } finally {db.close()}
  await build(options)
  await start()
  await permissions()
  browser = await chromium.launch({channel:'chrome'})
  await publishing()
  await checkProducts({call,page,click,button,signIn,admin,customer,capture,fits,base:()=>url,
    restart:async()=>{await server.close();await start()}})
  await storefront()
  await server.close()
  // build() leaves NODE_ENV in production. Keep this dev check out of the running demo's cache.
  process.env.NODE_ENV = 'development'
  server = await createServer({...options,cacheDir:join(temporary,'vite-cache')})
  await server.listen()
  url = 'http://127.0.0.1:'+server.httpServer.address().port
  const dev = await page(1024,768)
  await dev.goto(url+'/login')
  await signIn(dev,admin)
  await dev.getByText('Admin dashboard').waitFor()
  for(let n=0;n<9;n++) await call('login',401,{body:{...admin,password:customer.password}})
  await call('login',429,{body:admin})
  console.log('PASS Vite development server and login throttling')
  assert.deepEqual(errors,[])
} finally {
  await browser?.close()
  await server?.close()
  rmSync(temporary,{recursive:true,force:true})
}
