import { useCallback, useState } from 'react'
import { openStages, sortMessages, fillMessage, formatPhone } from './db.js'
import { webUrl } from './import.js'
import { waLink } from './ui.jsx'
import ImportLeads from './ImportLeads.jsx'
import { TagList } from './Tags.jsx'

const unique = (list, key) => [...new Set(list.map((l) => l[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b))
const landline = (phone) => /^55\d\d[2-5]\d{7}$/.test(phone)

// quem ainda não foi abordado, com o que é preciso para mandar a primeira mensagem
export default function Prospect({ leads, shown, stages, messages, onOpen, done, onNew, onImported }) {
  const [city, setCity] = useState('')
  const [niche, setNiche] = useState('')
  const [messageId, setMessageId] = useState(() => localStorage.getItem('crm_prospect_message') || '')
  const [importing, setImporting] = useState(false)
  const close = useCallback(() => setImporting(false), [])

  const [entry] = openStages(stages)
  const waiting = shown.filter((l) => l.stage_id === entry.id)
  const cities = unique(waiting, 'city')
  const niches = unique(waiting, 'niche')
  // um filtro que sumiu da lista não pode deixar a tela vazia sem explicação
  const inCity = cities.includes(city) ? city : ''
  const inNiche = niches.includes(niche) ? niche : ''
  const list = waiting.filter((l) => (!inCity || l.city === inCity) && (!inNiche || l.niche === inNiche))

  const options = sortMessages(messages || [], entry.id)
  const message = messageId === 'none' ? null : options.find((m) => String(m.id) === messageId) || options[0]
  const pick = (id) => { setMessageId(id); localStorage.setItem('crm_prospect_message', id) }

  return (
    <div className="prospect">
      <div className="head">
        <h2>Para abordar <span>{list.length}</span></h2>
        <button onClick={onNew}>+ Cadastrar um</button>
        <button className="primary" onClick={() => setImporting(true)}>Importar lista</button>
      </div>

      <div className="filters">
        <label>Cidade
          <select value={inCity} onChange={(e) => setCity(e.target.value)}>
            <option value="">Todas</option>
            {cities.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Nicho
          <select value={inNiche} onChange={(e) => setNiche(e.target.value)}>
            <option value="">Todos</option>
            {niches.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>Mensagem do botão Conversar
          <select value={message ? String(message.id) : 'none'} onChange={(e) => pick(e.target.value)}>
            {options.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            <option value="none">Sem texto</option>
          </select>
        </label>
      </div>

      {!list.length && <p className="empty">Ninguém esperando o primeiro contato. Importe uma lista ou cadastre um lead.</p>}
      {!!list.length && (
        <ul className="prospects">
          {list.map((l) => {
            const filled = message && fillMessage(message.body, l)
            const links = [['Instagram', webUrl(l.instagram)], ['Maps', webUrl(l.maps_url)], ['Site', webUrl(l.site)]].filter(([, url]) => url)
            return (
              <li className="box" key={l.id}>
                <div className="head">
                  <button className="open" onClick={() => onOpen(l)}>
                    <b>{l.company}</b>
                    <span className="sub">{[l.niche, l.city, formatPhone(l.phone) || 'sem telefone'].filter(Boolean).join(' · ')}
                      {l.phone && landline(l.phone) && ' (fixo)'}</span>
                    <TagList tags={l.tags} />
                  </button>
                  <div className="actions">
                    {l.phone && <a className="btn small primary" href={waLink(l.phone, filled?.text)} target="_blank" rel="noreferrer">Conversar</a>}
                    <button className="small" onClick={() => done(l)} title="Mover para a próxima etapa e cobrar em 3 dias">Já enviei</button>
                  </div>
                </div>
                {l.problem && <p>{l.problem}</p>}
                {!!links.length && (
                  <div className="links">
                    {links.map(([label, url]) => <a key={label} className="link" href={url} target="_blank" rel="noreferrer">{label} ↗</a>)}
                  </div>
                )}
                {l.phone && !!filled?.missing.length && (
                  <p className="warn">A mensagem vai com {filled.missing.map((m) => `{${m}}`).join(', ')} para você completar.</p>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {importing && (
        <ImportLeads leads={leads} stages={stages} onClose={close}
          onImported={(text) => { close(); onImported(text) }} />
      )}
    </div>
  )
}
