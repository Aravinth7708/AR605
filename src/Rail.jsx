import React, {useRef, useState} from 'react'
import {ArrowLeft, ArrowRight, ArrowUpRight, MoveHorizontal} from 'lucide-react'
import {pad} from './catalog'
import {money} from './product-options'

export function Arrows({step}) {
  if (!step) return null
  return [-1, 1].map(n => <button type="button" className={'round arrow ' + (n < 0 ? 'prev' : 'next')} key={n}
    aria-label={n < 0 ? 'Previous piece' : 'Next piece'} onClick={() => step(n)}>
    {n < 0 ? <ArrowLeft/> : <ArrowRight/>}
  </button>)
}

export default function Rail({list, index, choose, open, step}) {
  const gesture = useRef(null)
  const [turned, setTurned] = useState(false)
  const selected = list[index]
  const offset = Math.max(0,Math.min(index-4,list.length-9))
  const visible = list.slice(offset,offset+9)

  function release() {
    clearTimeout(gesture.current?.timer)
    setTurned(false)
  }

  function start(e) {
    if (!e.isPrimary || e.button !== 0) return
    const target = e.target.closest('[data-piece]')
    const state = {x: e.clientX, y: e.clientY, start: index, ignoreClick: false}
    gesture.current = state
    if (target) target.setPointerCapture(e.pointerId)
    else e.currentTarget.setPointerCapture(e.pointerId)
    if (selected.back && target?.dataset.piece === String(index)) {
      state.timer = setTimeout(() => {
        state.ignoreClick = true
        setTurned(true)
      }, 420)
    }
  }

  function move(e) {
    const state = gesture.current
    if (!e.isPrimary || !state || !e.buttons) return
    const dx = e.clientX - state.x
    if (Math.abs(dx) < 10 && !state.dragging) return
    if (!state.dragging && Math.abs(e.clientY - state.y) > Math.abs(dx)) return
    release()
    state.dragging = true
    state.ignoreClick = true
    const spacing = Math.max(50, e.currentTarget.clientWidth / 10)
    const distance = Math.sign(dx) * Math.floor(Math.abs(dx) / spacing + .62)
    choose((state.start - distance % list.length + list.length) % list.length)
  }

  return <>
    <section className="stage" aria-label="Interactive clothing rail" aria-roledescription="carousel">
      <Arrows step={list.length > 1 && step}/>
      <div className="track" onPointerDown={start} onPointerMove={move} onPointerUp={release}
        onPointerCancel={release} onContextMenu={e => e.preventDefault()}>
        <div className="rod" aria-hidden="true"/>
        {visible.map((item, positionIndex) => {
          const i = positionIndex+offset
          const active = i === index
          const before = i < index
          // Distribute the edge-on pieces across the space outside the open hanger.
          const slot = visible.length === 1 ? .5 : (positionIndex - (before || active ? 0 : 1) + (active ? 0 : .5)) / (visible.length - 1)
          const split = active ? .5 : before ? 0 : 1
          const position = 'calc(var(--inset) + (100% - 2 * var(--inset) - var(--gap)) * ' + slot + ' + var(--gap) * ' + split + ')'
          return <button key={item.id} data-piece={i} className={'hanger' + (active ? ' chosen' : '') + (item.uploaded ? ' uploaded' : '')}
            style={{left: position, '--depth': 12-Math.abs(i-index), '--length': item.length, '--direction': before ? 1 : -1}}
            aria-label={(active ? 'View ' : 'Select ') + item.name} aria-pressed={active}
            onClick={e => {
              if (e.detail && gesture.current?.ignoreClick) return
              if (active) open()
              else choose(i)
            }}>
            <img draggable="false" className="edge" src={item.side} alt=""/>
            <div className={'face' + (active && turned ? ' reverse' : '')}>
              <img draggable="false" src={item.front} alt=""/>
              {item.back && <img draggable="false" className="back" src={item.back} alt=""/>}
            </div>
          </button>
        })}
      </div>
    </section>
    <section className="rail-info" aria-label="Selected piece">
      <div className="counter">
        <span>{pad(index+1)}</span>
        <div className="line"><div style={{width: ((index+1) / list.length * 100)+'%'}}/></div>
        <span>{pad(list.length)}</span>
      </div>
      <div className="selection">
        <Arrows step={list.length > 1 && step}/>
        <div aria-live="polite" aria-atomic="true" key={selected.id} className="caption">
          <h2>{selected.name}</h2><span>{money(selected.cents)}</span>
        </div>
        <button className="primary view" onClick={open}>View details <ArrowUpRight size={17}/></button>
      </div>
      {list.length > 1 && <div className="gesture"><MoveHorizontal size={20}/> <span>Drag to browse</span><span>Swipe to browse</span></div>}
    </section>
  </>
}
