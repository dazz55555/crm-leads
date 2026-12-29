import { useState } from 'react'
import { stageColor } from './db.js'
import { Dot } from './ui.jsx'
import { TagList } from './Tags.jsx'
import { allTags, byLead, duration, stageTimes } from './tracking.js'

const DAY = 864e5
const count = (n) => (n === 1 ? '1 cliente' : n + ' clientes')

// todos os clientes, com o tempo que cada um passou em cada etapa
export default function Clients({ leads, stages, history, onOpen }) {
  const [stageId, setStageId] = useState('')
  const [past, setPast] = useState(false)
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const [tag, setTag] = useState('')

  if (history === null)
    return <p className="center">Para ver os tempos, rode <code>supabase/006_tags_e_tempo.sql</code> no SQL Editor do Supabase e atualize a página.</p>

  const paths = byLead(history)
  const tags = allTags(leads)
  const activeTag = tags.includes(tag) ? tag : ''
  const stage = stages.find((s) => String(s.id) === stageId)
  const now = Date.now()

  const rows = leads
    .map((lead) => {
      const times = stageTimes(lead, paths.get(lead.id), now)
      // o tempo que o filtro e a ordem usam: o da etapa escolhida ou, sem escolha, o da atual
      let time = times.current
      if (stage) time = past ? times.total.get(stage.id) : lead.stage_id === stage.id ? times.current : undefined
      return { lead, times, time }
    })
    .filter(({ lead, time }) => time !== undefined &&
      (!activeTag || lead.tags?.includes(activeTag)) &&
      (min === '' || time >= Number(min) * DAY) &&
      (max === '' || time < (Number(max) + 1) * DAY))
    .sort((a, b) => b.time - a.time)
  const columns = stages.filter((s) => rows.some((r) => r.times.total.has(s.id)))
  const average = rows.length ? rows.reduce((sum, r) => sum + r.time, 0) / rows.length : 0

  return (
    <div className="clients">
      <div className="head">
        <h2>Clientes <span>{rows.length}</span></h2>
        {stage && !!rows.length && <small>Média em {stage.name}: {duration(average)}</small>}
      </div>

      <div className="filters client-filters">
        <label>Etapa
          <select value={stageId} onChange={(e) => setStageId(e.target.value)}>
            <option value="">Todas</option>
            {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Tag
          <select value={activeTag} onChange={(e) => setTag(e.target.value)}>
            <option value="">Todas</option>
            {tags.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label>Há no mínimo (dias)
          <input type="number" min="0" value={min} onChange={(e) => setMin(e.target.value)} placeholder="0" />
        </label>
        <label>No máximo (dias)
          <input type="number" min="0" value={max} onChange={(e) => setMax(e.target.value)} placeholder="sem limite" />
        </label>
      </div>
      {stage && (
        <label className="check">
          <input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} />
          Incluir quem já passou por {stage.name} e saiu
        </label>
      )}

      {!rows.length && <p className="empty">Nenhum cliente com esses filtros.</p>}
      {!!rows.length && (
        <div className="times">
          <table>
            <thead>
              <tr>
                <th scope="col">Cliente</th>
                {columns.map((s) => <th scope="col" key={s.id}><Dot color={stageColor(s, stages)} /> {s.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ lead, times }) => {
                const at = stages.find((s) => s.id === lead.stage_id)
                return (
                  <tr key={lead.id}>
                    <th scope="row">
                      <button className="open" onClick={() => onOpen(lead)}>
                        <b>{lead.company}</b>
                        {at && <span className="sub"><Dot color={stageColor(at, stages)} />{at.name} há {duration(times.current)}</span>}
                        <TagList tags={lead.tags} />
                      </button>
                    </th>
                    {columns.map((s) => (
                      <td key={s.id} className={s.id === lead.stage_id ? 'here' : undefined} style={{ '--c': stageColor(s, stages) }}>
                        {times.total.has(s.id) ? duration(times.total.get(s.id)) : '—'}
                      </td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
