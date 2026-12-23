import { useState } from 'react'
import { inDays, openStages, stageColor } from './db.js'
import { insights } from './insights.js'
import { waLink } from './ui.jsx'

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

const Tag = ({ stage, stages }) => <span className="tag" style={{ '--c': stageColor(stage, stages) }}>{stage.name}</span>

export default function Home({ leads, stages, activities, matches, onOpen, patch, done, onBoard, onNew }) {
  const [limit, setLimit] = useState(8)
  const [goal, setGoal] = useState(() => localStorage.getItem('crm_goal') || '10')
  const data = insights(leads, stages, activities)
  const [entry] = openStages(stages)

  // buscando: mostra quem bate com o texto, mesmo quem não está na fila
  if (matches) {
    return (
      <div className="home">
        <section className="card-box">
          <h2>Resultados <span>{matches.length}</span></h2>
          <ul className="queue">
            {matches.map((l) => (
              <li className="todo" key={l.id}>
                <button className="open" onClick={() => onOpen(l)}>
                  <b>{l.company}</b>
                  <span className="reason">{[l.contact, l.phone, l.city].filter(Boolean).join(' · ')}</span>
                </button>
                <Tag stage={stages.find((s) => s.id === l.stage_id)} stages={stages} />
              </li>
            ))}
          </ul>
          {!matches.length && <p className="muted">Nada encontrado. Tente outro nome ou número.</p>}
        </section>
      </div>
    )
  }

  const rate = data.contacted ? Math.round((data.answered / data.contacted) * 100) + '%' : '—'
  const progress = Math.min(1, data.approachedToday / (Number(goal) || 1))
  const biggest = Math.max(1, ...data.funnel.map((f) => f.count))

  return (
    <div className="home">
      <div className="stats">
        <div className="stat">
          <span>Abordagens hoje</span>
          <b>{data.approachedToday} <label className="goal">de
            <input type="number" min="1" aria-label="Meta diária de abordagens" value={goal}
              onChange={(e) => { setGoal(e.target.value); localStorage.setItem('crm_goal', e.target.value) }} />
          </label></b>
          <div className="meter"><i style={{ display: 'block', width: '100%', transform: `scaleX(${progress})` }} /></div>
        </div>
        <div className="stat">
          <span>Taxa de resposta</span>
          <b>{rate}</b>
          <small>{data.answered} de {plural(data.contacted, 'abordado respondeu', 'abordados responderam')}</small>
        </div>
        <div className="stat">
          <span>Em negociação</span>
          <b>{money.format(data.negotiating.value)}</b>
          <small>{plural(data.negotiating.count, 'lead perto de fechar', 'leads perto de fechar')}</small>
        </div>
        <div className="stat">
          <span>Vendido no mês</span>
          <b>{money.format(data.sold.value)}</b>
          <small>{plural(data.sold.count, 'venda', 'vendas')}</small>
        </div>
      </div>

      <div className="home-grid">
        <section className="card-box" aria-label="Fazer agora">
          <h2>Fazer agora <span>{data.queue.length}</span></h2>
          {!data.queue.length && (
            <>
              <p className="muted">Tudo em dia. Hora de buscar novos leads.</p>
              <button className="primary" onClick={onNew}>+ Novo lead</button>
            </>
          )}
          <ul className="queue">
            {data.queue.slice(0, limit).map(({ lead, stage, reason, tone }) => (
              <li className="todo" key={lead.id}>
                <button className="open" onClick={() => onOpen(lead)}>
                  <b>{lead.company}{lead.value ? <small> · {money.format(lead.value)}</small> : null}</b>
                  <span className={'reason ' + tone}>{reason}</span>
                </button>
                <Tag stage={stage} stages={stages} />
                <div className="actions">
                  {lead.phone && <a className="btn small primary" href={waLink(lead.phone)} target="_blank" rel="noreferrer">Conversar</a>}
                  <button className="small" onClick={() => done(lead)}
                    title={stage.id === entry.id ? 'Mover para a próxima etapa e cobrar em 3 dias' : 'Registrar o contato e cobrar de novo em 3 dias'}>
                    {stage.id === entry.id ? 'Já enviei' : 'Feito'}
                  </button>
                  <button className="small ghost" title="Ver isso amanhã"
                    onClick={() => patch(lead, { next_date: inDays(1), next_action: lead.next_action || 'Retomar contato' }, `${lead.company}: fica para amanhã`)}>
                    Adiar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {data.queue.length > limit && (
            <button className="ghost more" onClick={() => setLimit(limit + 10)}>Ver mais {data.queue.length - limit}</button>
          )}
        </section>

        <aside className="card-box" aria-label="Funil">
          <h2>Funil</h2>
          <div className="funnel">
            {data.funnel.map(({ stage, count }) => (
              <button key={stage.id} onClick={onBoard} title="Abrir o quadro">
                <span>{stage.name}<b>{count}</b></span>
                <i style={{ '--c': stageColor(stage, stages), width: `${(count / biggest) * 100}%`, opacity: count ? 1 : 0.25 }} />
              </button>
            ))}
          </div>
          {data.lost > 0 && <p className="muted">{plural(data.lost, 'lead perdido', 'leads perdidos')}</p>}
        </aside>
      </div>
    </div>
  )
}
