import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { db, run, openStages, stageColor } from './db.js'
import { isSilent } from './insights.js'

// tons que se leem bem no tema escuro
const SWATCHES = ['#9aa8bd', '#6ea8fe', '#4fd3e6', '#3fdc98', '#a6d75b', '#f0cb62', '#ff9f5a', '#ff7b72', '#ee8fee', '#b49cfd']

function ColorPicker({ color, name, disabled, onPick }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const wait = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !box.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', close) }
  }, [open])
  const pick = (value) => { clearTimeout(wait.current); setOpen(false); onPick(value) }

  return (
    <span className="color" ref={box}>
      <button type="button" className="swatch" style={{ '--c': color }} aria-label={'Cor de ' + name} aria-expanded={open}
        disabled={disabled} onClick={() => setOpen(!open)} />
      {open && (
        <div className="palette">
          {SWATCHES.map((c) => (
            <button type="button" key={c} className="swatch" style={{ '--c': c }} aria-label={'Cor ' + c} aria-pressed={c === color} onClick={() => pick(c)} />
          ))}
          <label>Outra cor
            {/* o seletor dispara a cada movimento: grava só quando parar */}
            <input type="color" defaultValue={color} onChange={(e) => {
              const value = e.target.value
              clearTimeout(wait.current)
              wait.current = setTimeout(() => onPick(value), 400)
            }} />
          </label>
          <button type="button" className="ghost small" onClick={() => pick(null)}>Voltar à cor padrão</button>
        </div>
      )}
    </span>
  )
}

export default function Stages({ stages, leads, reload }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [order, setOrder] = useState(null) // ids na ordem provisória, enquanto arrasta ou salva
  const [dragging, setDragging] = useState(null)
  const drag = useRef(null)
  const listRef = useRef(null)
  const tops = useRef(new Map())

  const list = order ? order.map((id) => stages.find((s) => s.id === id)).filter(Boolean) : stages
  const canColor = stages.some((s) => 'color' in s) // a coluna vem do script 003
  const [first, sent] = openStages(list.map((s, i) => ({ ...s, position: i })))

  // as outras etapas deslizam para abrir espaço
  useLayoutEffect(() => {
    for (const row of listRef.current.children) {
      const id = Number(row.dataset.id)
      const before = tops.current.get(id)
      const now = row.offsetTop
      if (before !== undefined && before !== now && id !== dragging && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        row.animate([{ transform: `translateY(${before - now}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
      tops.current.set(id, now)
    }
  })

  async function act(fn) {
    setError('')
    try { await fn() } catch (e) { setError(e.message) }
    await reload()
  }
  const update = (id, values) => run(db.from('crm_stages').update(values).eq('id', id).select().single())

  async function savePositions(ids) {
    await act(async () => {
      for (const [i, id] of ids.entries())
        if (stages.find((s) => s.id === id).position !== i + 1) await update(id, { position: i + 1 })
    })
    setOrder(null)
  }

  const moved = (ids, id, to) => {
    const next = ids.filter((x) => x !== id)
    next.splice(to, 0, id)
    return next
  }

  function start(e, id) {
    if (e.button !== 0 || e.target.closest('input, select, .remove, .color')) return
    e.preventDefault()
    document.activeElement?.blur() // salva um nome que ainda estava sendo digitado
    drag.current = { id, ids: list.map((s) => s.id) }
    listRef.current.setPointerCapture(e.pointerId)
    setDragging(id); setOrder(drag.current.ids)
  }
  function move(e) {
    const d = drag.current
    if (!d) return
    const others = [...listRef.current.children].filter((row) => Number(row.dataset.id) !== d.id)
    const y = e.clientY - listRef.current.getBoundingClientRect().top // posição no layout, sem a animação
    let to = others.findIndex((row) => y < row.offsetTop + row.offsetHeight / 2)
    if (to < 0) to = others.length
    const next = moved(d.ids, d.id, to)
    if (next.join() !== d.ids.join()) { d.ids = next; setOrder(next) }
  }
  function end() {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDragging(null)
    savePositions(d.ids)
  }
  // teclado: foco no puxador e setas para cima ou para baixo
  function nudge(e, id, index) {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!step || index + step < 0 || index + step >= list.length) return
    e.preventDefault()
    const next = moved(list.map((s) => s.id), id, index + step)
    setOrder(next)
    savePositions(next)
  }

  return (
    <div className="stages">
      <h2>Etapas do funil</h2>
      <p className="muted">Arraste para mudar a ordem. Clique na bolinha para trocar a cor e no nome para renomear.</p>
      {error && <p className="error">{error}</p>}
      {!canColor && <p className="notice">Para escolher cores, rode <code>supabase/003_cores.sql</code> no SQL Editor do Supabase e atualize a página.</p>}
      <ul className="list" ref={listRef} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        {list.map((s, i) => {
          const count = leads.filter((l) => l.stage_id === s.id).length
          return (
            <li className={dragging === s.id ? 'stage dragging' : 'stage'} key={s.id} data-id={s.id} onPointerDown={(e) => start(e, s.id)}>
              <button type="button" className="grip" aria-label={`Mover ${s.name} (setas para cima ou para baixo)`}
                onKeyDown={(e) => nudge(e, s.id, i)}>⋮⋮</button>
              <ColorPicker color={stageColor(s, list.map((x, n) => ({ ...x, position: n })))} name={s.name} disabled={!canColor}
                onPick={(color) => act(() => update(s.id, { color }))} />
              <input aria-label="Nome da etapa" defaultValue={s.name}
                onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== s.name) act(() => update(s.id, { name: v })) }} />
              <select aria-label="Tipo" value={s.kind} onChange={(e) => act(() => update(s.id, { kind: e.target.value }))}>
                <option value="aberta">Em andamento</option><option value="ganho">Ganho</option><option value="perdido">Perdido</option>
              </select>
              <button className="small danger remove" disabled={count > 0 || stages.length === 1} title={count ? 'Mova os leads antes de excluir' : ''}
                onClick={() => act(() => run(db.from('crm_stages').delete().eq('id', s.id).select().single()))}>Excluir</button>
              {isSilent(s) && <small>Pelo nome, conta como abordado que não respondeu e fica fora da negociação.</small>}
              {s.id === first?.id && <small>Entrada: leads que você ainda vai abordar.</small>}
              {s.id === sent?.id && <small>Automática: recebe quem você já mandou mensagem no WhatsApp.</small>}
            </li>
          )
        })}
      </ul>
      <form className="row" onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        act(async () => {
          await run(db.from('crm_stages').insert({ name: name.trim(), position: Math.max(0, ...stages.map((s) => s.position)) + 1 }))
          setName('')
        })
      }}>
        <input aria-label="Nova etapa" placeholder="Nova etapa" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary" disabled={!name.trim()}>Adicionar</button>
      </form>
    </div>
  )
}
