import { useRef, useState } from 'react'
import { stageColor } from './db.js'
import { Dot, Due, waLink } from './ui.jsx'
import { TagList } from './Tags.jsx'
import { byLead, duration, stageTimes } from './tracking.js'

export default function Board({ leads, stages, history, onOpen, patch }) {
  const [over, setOver] = useState(null)
  const [panning, setPanning] = useState(false)
  const board = useRef(null)
  const pan = useRef(null)
  const paths = byLead(history)
  const move = (lead, stage) => lead.stage_id !== stage.id &&
    patch(lead, { stage_id: stage.id }, `${lead.company} → ${stage.name}`)

  // arrastar o fundo do quadro rola para os lados (e a coluna para cima e para baixo)
  function startPan(e) {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('.card, button, a, input, select')) return
    const cards = e.target.closest('.col')?.querySelector('.cards')
    pan.current = { x: e.clientX, y: e.clientY, left: board.current.scrollLeft, cards, top: cards?.scrollTop ?? 0 }
    e.preventDefault()
    board.current.setPointerCapture(e.pointerId)
    setPanning(true)
  }
  function movePan(e) {
    const p = pan.current
    if (!p) return
    board.current.scrollLeft = p.left - (e.clientX - p.x)
    if (p.cards) p.cards.scrollTop = p.top - (e.clientY - p.y)
  }
  const endPan = () => { pan.current = null; setPanning(false) }

  // ao levar um cartão até a borda, o quadro acompanha
  function followDrag(e) {
    const r = board.current.getBoundingClientRect()
    if (e.clientX > r.right - 90) board.current.scrollLeft += 18
    else if (e.clientX < r.left + 90) board.current.scrollLeft -= 18
  }

  return (
    <div ref={board} className={panning ? 'board panning' : 'board'} onDragOver={followDrag}
      onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan}>
      {stages.map((s, i) => {
        const cards = leads.filter((l) => l.stage_id === s.id)
        const next = stages[i + 1]?.kind !== 'perdido' && s.kind === 'aberta' ? stages[i + 1] : null
        return (
          <section key={s.id} aria-label={s.name} className={over === s.id ? 'col over' : 'col'}
            onDragOver={(e) => { e.preventDefault(); setOver(s.id) }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) }}
            onDrop={(e) => {
              e.preventDefault(); setOver(null)
              const lead = leads.find((l) => l.id === Number(e.dataTransfer.getData('text')))
              if (lead) move(lead, s)
            }}>
            <h2><Dot color={stageColor(s, stages)} />{s.name} <span>{cards.length}</span></h2>
            <div className="cards">
              {cards.map((l) => (
                <article key={l.id} className="card" draggable onDragStart={(e) => e.dataTransfer.setData('text', l.id)}
                  onDragEnd={() => setOver(null)}>
                  <button className="open" onClick={() => onOpen(l)}>
                    <b>{l.company}</b>
                    {(l.contact || l.city) && <span className="sub">{[l.contact, l.city].filter(Boolean).join(' · ')}</span>}
                    {l.next_action && <span className="sub">{l.next_action}</span>}
                    {history && <span className="sub">Há {duration(stageTimes(l, paths.get(l.id)).current)} nesta etapa</span>}
                    <TagList tags={l.tags} />
                    <Due date={l.next_date} />
                  </button>
                  {(l.phone || next) && (
                    <div className="actions">
                      {l.phone && <a className="btn small" href={waLink(l.phone)} target="_blank" rel="noreferrer">WhatsApp</a>}
                      {next && <button className="small" title={'Mover para ' + next.name} onClick={() => move(l, next)}>Avançar →</button>}
                    </div>
                  )}
                </article>
              ))}
              {!cards.length && <p className="empty">Arraste um lead para cá</p>}
            </div>
          </section>
        )
      })}
    </div>
  )
}
