import { useEffect, useState } from 'react'
import { db, run, openStages, formatPhone } from './db.js'
import { MODEL, parseList } from './import.js'

export default function ImportLeads({ leads, stages, onClose, onImported }) {
  const [source, setSource] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const result = parseList(source, leads)
  const count = result?.fresh?.length || 0

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const stage_id = openStages(stages)[0].id
      // em lote, todas as linhas precisam das mesmas colunas: ou todas levam tags ou nenhuma
      // (sem tags, a importação continua funcionando antes do script 006)
      const tagged = result.fresh.some(({ lead }) => lead.tags.length)
      const rows = result.fresh.map(({ lead: { tags, ...lead } }) => ({ ...lead, stage_id, ...(tagged && { tags }) }))
      const saved = await run(db.from('crm_leads').insert(rows).select())
      const notes = saved.flatMap((row, i) => {
        const note = [result.origin, result.fresh[i].note].filter(Boolean).join(' — ')
        return note ? [{ lead_id: row.id, note }] : []
      })
      let message = saved.length === 1 ? '1 lead importado' : `${saved.length} leads importados`
      // os leads já entraram: se as anotações falharem, não repetir a importação
      if (notes.length) await run(db.from('crm_activities').insert(notes)).catch(() => { message += ' (sem as observações)' })
      onImported(message)
    } catch (e) {
      setError(/instagram|maps_url/.test(e.message) ? 'Falta rodar supabase/005_prospeccao.sql no Supabase.'
        : /tags/.test(e.message) ? 'Falta rodar supabase/006_tags_e_tempo.sql no Supabase.' : e.message)
      setBusy(false)
    }
  }

  const copyModel = () => navigator.clipboard.writeText(JSON.stringify(MODEL, null, 2))
    .then(() => setCopied(true)).catch(() => setError('Não consegui copiar. O modelo está em modelo-leads.json.'))

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !source) onClose() }}>
      <form className="drawer" onSubmit={submit}>
        <div className="drawer-head">
          <h2>Importar leads</h2>
          <button type="button" className="ghost" aria-label="Fechar" onClick={onClose}>✕</button>
        </div>

        <div className="drawer-body">
          <label>Lista em JSON
            <textarea rows="10" className="code" value={source} onChange={(e) => setSource(e.target.value)}
              placeholder={'{ "leads": [ { "empresa": "…", "telefone": "…" } ] }'} spellCheck="false" />
          </label>
          <label>Ou escolha o arquivo
            <input type="file" accept=".json,application/json"
              onChange={async (e) => { const file = e.target.files[0]; if (file) setSource(await file.text()) }} />
          </label>
          <button type="button" className="small" onClick={copyModel}>{copied ? 'Modelo copiado' : 'Copiar modelo'}</button>

          {result?.error && <p className="error">{result.error}</p>}
          {count > 0 && (
            <section>
              <h2>Vão entrar <span>{count}</span></h2>
              <ul className="preview-list">
                {result.fresh.map(({ lead }, i) => (
                  <li key={i}><b>{lead.company}</b><small>{[formatPhone(lead.phone) || 'sem telefone', lead.city].filter(Boolean).join(' · ')}</small></li>
                ))}
              </ul>
            </section>
          )}
          {[['Já existem, ficam de fora', result?.repeated], ['Com problema, ficam de fora', result?.invalid]].map(([title, list]) => !!list?.length && (
            <section key={title}>
              <h2>{title} <span>{list.length}</span></h2>
              <ul className="preview-list">
                {list.map((x, i) => <li key={i}><b>{x.name}</b><small>{x.reason}</small></li>)}
              </ul>
            </section>
          ))}
        </div>

        <div className="drawer-foot">
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={busy || !count}>
            {busy ? 'Importando…' : count === 1 ? 'Importar 1 lead' : `Importar ${count || ''} leads`}
          </button>
          <button type="button" onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </div>
  )
}
