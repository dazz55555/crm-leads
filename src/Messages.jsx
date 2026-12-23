import { useEffect, useRef, useState } from 'react'
import { db, run, fillMessage, stageColor } from './db.js'

const FIELDS = [['saudacao', 'saudação'], ['empresa', 'empresa'], ['nome', 'nome do contato'], ['cidade', 'cidade']]
const SAMPLE = { company: 'Padaria Bom Pão', contact: 'Ana', city: 'Campinas' }

function MessageForm({ message, stages, onSaved, onCancel }) {
  const [name, setName] = useState(message.name || '')
  const [body, setBody] = useState(message.body || '')
  const [stageId, setStageId] = useState(message.stage_id ?? '')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const area = useRef(null)
  // sem clicar no texto, os campos entram no fim dele
  useEffect(() => { area.current.setSelectionRange(area.current.value.length, area.current.value.length) }, [])

  // coloca o campo onde o cursor está
  function insert(field) {
    const el = area.current
    const token = `{${field}}`
    const start = el.selectionStart
    setBody(body.slice(0, start) + token + body.slice(el.selectionEnd))
    setTimeout(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length) })
  }

  async function act(query) {
    setBusy(true); setError('')
    try { await run(query); await onSaved() } catch (e) { setError(e.message); setBusy(false) }
  }

  function submit(e) {
    e.preventDefault()
    const values = { name: name.trim(), body: body.trim(), stage_id: Number(stageId) || null }
    const table = db.from('crm_messages')
    act(message.id ? table.update(values).eq('id', message.id).select().single() : table.insert(values))
  }

  return (
    <form className="box" onSubmit={submit}>
      <div className="pair">
        <label>Nome<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Primeiro contato" required autoFocus /></label>
        <label>Sugerir na etapa
          <select value={stageId} onChange={(e) => setStageId(e.target.value)}>
            <option value="">Qualquer etapa</option>
            {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>
      <label>Mensagem
        <textarea ref={area} rows={5} value={body} onChange={(e) => setBody(e.target.value)} required
          placeholder="{saudacao}! Vi que a {empresa} ainda não tem um site…" />
      </label>
      <div className="chips">
        {FIELDS.map(([field, label]) => <button type="button" className="chip" key={field} onClick={() => insert(field)}>+ {label}</button>)}
      </div>
      {body.trim() && (
        <div className="preview">
          <small>Como vai ficar (exemplo com a {SAMPLE.company})</small>
          <p className="bubble">{fillMessage(body, SAMPLE).text}</p>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="primary" disabled={busy || !name.trim() || !body.trim()}>Salvar</button>
        <button type="button" className="ghost" onClick={onCancel}>Cancelar</button>
        {message.id && (
          <button type="button" className="ghost danger end" disabled={busy}
            onClick={() => (confirm ? act(db.from('crm_messages').delete().eq('id', message.id).select().single()) : setConfirm(true))}>
            {confirm ? 'Confirmar exclusão' : 'Excluir'}
          </button>
        )}
      </div>
    </form>
  )
}

export default function Messages({ messages, stages, reload }) {
  const [editing, setEditing] = useState(null) // id em edição, ou 'nova'
  if (messages === undefined) return <p className="center">Carregando…</p>
  if (messages === null) return (
    <div className="messages">
      <h2>Mensagens prontas</h2>
      <p className="notice">Para usar, rode <code>supabase/004_mensagens.sql</code> no SQL Editor do Supabase e atualize a página.</p>
    </div>
  )
  const saved = async () => { await reload(); setEditing(null) }
  const form = (message) => <MessageForm message={message} stages={stages} onSaved={saved} onCancel={() => setEditing(null)} />

  return (
    <div className="messages">
      <div className="head">
        <h2>Mensagens prontas</h2>
        <button className="primary" onClick={() => setEditing('nova')}>+ Nova mensagem</button>
      </div>
      <p className="muted">A extensão mostra estas mensagens na conversa e na hora de abordar um número. O texto vai para a caixa e você confere antes de enviar.</p>
      {editing === 'nova' && form({})}
      {!messages.length && editing !== 'nova' && <p className="empty">Nenhuma mensagem ainda. Comece pela do primeiro contato.</p>}
      <ul>
        {messages.map((m) => {
          const stage = stages.find((s) => s.id === m.stage_id)
          return (
            <li key={m.id}>
              {editing === m.id ? form(m) : (
                <div className="box">
                  <div className="head">
                    <h2>{m.name}</h2>
                    <span className="tag" style={{ '--c': stage ? stageColor(stage, stages) : '#9aa8bd' }}>{stage?.name || 'Qualquer etapa'}</span>
                    <button className="small" onClick={() => setEditing(m.id)}>Editar</button>
                  </div>
                  <p className="bubble">{m.body}</p>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
