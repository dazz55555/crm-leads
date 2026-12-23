import { useState } from 'react'
import { findPhone, formatPhone, samePhone, openStages, fillMessage, sortMessages } from '../src/db.js'

// lê a área de transferência sem precisar de foco; só acontece quando você pede
export function readClipboard() {
  const area = document.createElement('textarea')
  document.body.append(area)
  area.focus()
  document.execCommand('paste')
  const text = area.value
  area.remove()
  return text
}

const NOT_FOUND = 'Não achei um telefone no que foi copiado.'

export default function Approach({ request, leads, stages, messages, onOpen, onApproach }) {
  const [number, setNumber] = useState(request?.phone ? formatPhone(request.phone) : '')
  const [company, setCompany] = useState('')
  const [messageId, setMessageId] = useState(undefined) // undefined = a sugerida; null = sem mensagem
  const [edited, setEdited] = useState(null) // texto ajustado à mão
  const [notice, setNotice] = useState(request && !request.phone ? NOT_FOUND : '')
  const [busy, setBusy] = useState(false)

  const phone = findPhone(number)
  const lead = phone && leads.find((l) => samePhone(l.phone, phone))
  const stage = (lead && stages.find((s) => s.id === lead.stage_id)) || openStages(stages)[0] || stages[0]
  const options = sortMessages(messages || [], stage.id)
  const chosen = messageId === undefined
    ? options.find((m) => m.stage_id === stage.id || m.stage_id == null)
    : options.find((m) => m.id === messageId)
  const text = edited ?? (chosen ? fillMessage(chosen.body, lead || { company }).text : '')
  const unfilled = text.match(/\{(empresa|nome|cidade)\}/gi)

  const choose = (id) => { setMessageId(id); setEdited(null) }
  function paste() {
    const found = findPhone(readClipboard())
    setNotice(found ? '' : NOT_FOUND)
    if (found) { setNumber(formatPhone(found)); setEdited(null) }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    await onApproach({ phone, company, text })
    setBusy(false)
  }

  return (
    <form className="box approach" onSubmit={submit}>
      <label>Número
        <span className="row">
          <input value={number} autoFocus inputMode="tel" placeholder="(19) 99999-9999"
            onChange={(e) => { setNumber(e.target.value); setNotice(''); setEdited(null) }} />
          <button type="button" onClick={paste}>Colar</button>
        </span>
      </label>
      {notice && <p className="warn">{notice}</p>}
      {number && !phone && !notice && <p className="warn">Número incompleto: inclua o DDD.</p>}

      {lead ? (
        <div className="preview">
          <p className="warn">Este número já está no CRM.</p>
          <button type="button" className="open" onClick={() => onOpen(lead)}>
            <b>{lead.company}</b><span className="sub">{stage.name}{lead.next_action ? ` · ${lead.next_action}` : ''}</span>
          </button>
        </div>
      ) : (
        <label>Nome da empresa (opcional)
          <input value={company} onChange={(e) => { setCompany(e.target.value); setEdited(null) }} placeholder="Padaria Bom Pão" />
        </label>
      )}

      {messages?.length ? (
        <fieldset>
          <legend>Mensagem</legend>
          <div className="chips">
            {options.map((m) => (
              <button type="button" className="chip" key={m.id} aria-pressed={chosen?.id === m.id} onClick={() => choose(m.id)}>{m.name}</button>
            ))}
            <button type="button" className="chip" aria-pressed={!chosen} onClick={() => choose(null)}>Sem mensagem</button>
          </div>
        </fieldset>
      ) : (
        <p className="muted">{messages ? 'Crie mensagens prontas no painel, na aba Mensagens.' : 'Para usar mensagens prontas, rode o script 004 no Supabase.'}</p>
      )}
      {(chosen || edited !== null) && (
        <label>Vai para a caixa de texto
          <textarea rows={6} value={text} onChange={(e) => setEdited(e.target.value)} />
        </label>
      )}
      {unfilled && <p className="warn">Falta completar: {[...new Set(unfilled)].join(', ')}</p>}

      <button className="primary wide" disabled={!phone || busy}>{busy ? 'Abrindo…' : 'Abrir conversa'}</button>
      <small>Nada é enviado: confira no WhatsApp e aperte Enter.</small>
    </form>
  )
}
