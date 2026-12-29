import { useEffect, useState } from 'react'
import { db, run, normalizePhone, validPhone } from './db.js'
import { StageChips, DateChips, waLink } from './ui.jsx'
import { TagInput } from './Tags.jsx'
import { duration, stageTimes } from './tracking.js'

const DETAILS = [
  ['contact', 'Nome do contato'], ['niche', 'Nicho'], ['city', 'Cidade'],
  ['site', 'Site atual'], ['value', 'Valor estimado (R$)'],
  ['instagram', 'Instagram (link)'], ['maps_url', 'Google Maps (link)'],
]

export default function LeadForm({ lead, stages, tags = [], onClose, onSaved }) {
  const [initial] = useState(() => ({ stage_id: stages[0].id, ...lead }))
  const [form, setForm] = useState(initial)
  const [history, setHistory] = useState([])
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [path, setPath] = useState(null) // por onde passou; null = sem o script 006 (ou carregando)

  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const put = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const field = (k) => ({ value: form[k] ?? '', onChange: (e) => put(k, e.target.value) })
  const number = validPhone(normalizePhone(form.phone))

  const loadHistory = () =>
    run(db.from('crm_activities').select('*').eq('lead_id', lead.id).order('id', { ascending: false }))
      .then(setHistory).catch((e) => setError(e.message))
  useEffect(() => { if (lead.id) loadHistory() }, [])
  // consulta também no lead novo: é assim que se sabe se as tags já existem no banco
  useEffect(() => {
    run(db.from('crm_stage_history').select('stage_id,entered_at').eq('lead_id', lead.id || 0))
      .then(setPath).catch(() => setPath(null))
  }, [])
  const times = lead.id && path && stageTimes(lead, path)
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  async function act(fn) {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e.message) }
    setBusy(false)
  }

  const save = (e) => {
    e.preventDefault()
    act(async () => {
      const phone = normalizePhone(form.phone)
      if (phone && !validPhone(phone)) throw new Error('Telefone incompleto: informe o DDD.')
      const row = { stage_id: Number(form.stage_id), phone }
      for (const k of ['company', 'contact', 'niche', 'city', 'site', 'problem', 'next_action', 'next_date'])
        row[k] = form[k]?.trim() || null
      // só vão se preenchidos ou já existentes, para salvar continuar funcionando sem o script 005
      for (const k of ['instagram', 'maps_url']) if (form[k] !== undefined) row[k] = form[k]?.trim() || null
      const value = String(form.value ?? '').trim()
      row.value = value === '' ? null : Number(value)
      if (path && form.tags !== undefined) row.tags = form.tags
      const saved = await run(lead.id
        ? db.from('crm_leads').update(row).eq('id', lead.id).select().single()
        : db.from('crm_leads').insert(row).select().single())
      onSaved(saved, lead.id ? 'Alterações salvas' : 'Lead adicionado')
    })
  }

  const addNote = () => act(async () => {
    if (!note.trim()) return
    await run(db.from('crm_activities').insert({ lead_id: lead.id, note: note.trim() }))
    setNote(''); await loadHistory()
  })

  const remove = () => act(async () => {
    await run(db.from('crm_leads').delete().eq('id', lead.id).select().single())
    onSaved(null, 'Lead excluído')
  })

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !dirty) onClose() }}>
      <form className="drawer" onSubmit={save}>
        <div className="drawer-head">
          <h2>{lead.id ? lead.company : 'Novo lead'}</h2>
          <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}>✕</button>
        </div>

        <div className="drawer-body">
          <label>Empresa<input {...field('company')} required autoFocus={!lead.id} /></label>
          <label>Telefone (com DDD)<input {...field('phone')} inputMode="tel" /></label>
          {number && <a className="link" href={waLink(number)} target="_blank" rel="noreferrer">Abrir conversa no WhatsApp →</a>}

          <fieldset>
            <legend>Etapa</legend>
            <StageChips stages={stages} value={form.stage_id} onChange={(id) => put('stage_id', id)} />
          </fieldset>

          <fieldset>
            <legend>Próximo passo</legend>
            <input aria-label="O que fazer" placeholder="Ex.: cobrar resposta" {...field('next_action')} />
            <DateChips value={form.next_date} onChange={(d) => put('next_date', d)} />
            <input type="date" aria-label="Data do próximo passo" {...field('next_date')} />
          </fieldset>

          {path && <TagInput value={form.tags || []} options={tags} onChange={(v) => put('tags', v)} />}

          <details open={[...DETAILS.map(([k]) => k), 'problem'].some((k) => initial[k])}>
            <summary>Mais detalhes</summary>
            <div className="grid">
              {DETAILS.map(([k, label]) => (
                <label key={k}>{label}
                  <input {...field(k)} {...(k === 'value' ? { type: 'number', min: 0, step: '0.01' } : {})} />
                </label>
              ))}
            </div>
            <label>Problema observado<textarea rows="3" {...field('problem')} /></label>
          </details>

          {times && (
            <section className="history">
              <h3>Tempo em cada etapa</h3>
              <ul className="stage-times">
                {[...stages, { id: null, name: 'Antes da primeira mudança' }].filter((s) => times.total.has(s.id)).map((s) => (
                  <li key={s.id ?? 'antes'} className={s.id === lead.stage_id ? 'here' : undefined}>
                    <span>{s.name}{s.id === lead.stage_id && ' (atual)'}</span><b>{duration(times.total.get(s.id))}</b>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {lead.id && (
            <section className="history">
              <h3>Histórico</h3>
              <div className="row">
                <input aria-label="Nova anotação" placeholder="Nova anotação" value={note} onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNote() } }} />
                <button type="button" onClick={addNote} disabled={busy || !note.trim()}>Anotar</button>
              </div>
              <ul>
                {history.map((h) => (
                  <li key={h.id}>{h.note}<small>{new Date(h.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="drawer-foot">
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
          <button type="button" onClick={onClose}>Cancelar</button>
          {lead.id && (
            <button type="button" className="ghost danger" disabled={busy}
              onClick={() => (confirming ? remove() : setConfirming(true))} onBlur={() => setConfirming(false)}>
              {confirming ? 'Excluir mesmo?' : 'Excluir'}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
