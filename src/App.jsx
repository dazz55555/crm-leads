import { useCallback, useEffect, useState } from 'react'
import { db, run, inDays, openStages } from './db.js'
import { Toast } from './ui.jsx'
import Home from './Home.jsx'
import Board from './Board.jsx'
import LeadForm from './LeadForm.jsx'
import Stages from './Stages.jsx'
import Messages from './Messages.jsx'
import Prospect from './Prospect.jsx'
import Clients from './Clients.jsx'
import { allTags } from './tracking.js'

export default function App() {
  const [session, setSession] = useState(undefined)
  useEffect(() => {
    if (!db) return
    db.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = db.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  if (!db) return <p className="center">Copie <code>.env.example</code> para <code>.env</code>, preencha e reinicie.</p>
  if (session === undefined) return <p className="center">Carregando…</p>
  return session ? <Crm /> : <Login />
}

function Login() {
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    const f = new FormData(e.target)
    const { error } = await db.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') })
    if (error) setError('Não foi possível entrar: ' + error.message)
  }
  return (
    <form className="login" onSubmit={submit}>
      <h1>CRM de Leads</h1>
      <label>E-mail<input name="email" type="email" required autoFocus /></label>
      <label>Senha<input name="password" type="password" required /></label>
      <button className="primary">Entrar</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

function Crm() {
  const [tab, setTab] = useState('inicio')
  const [stages, setStages] = useState(null)
  const [leads, setLeads] = useState([])
  const [activities, setActivities] = useState([])
  const [messages, setMessages] = useState(undefined) // null = tabela ainda não criada
  const [history, setHistory] = useState(null) // etapas por onde cada lead passou; null = sem o script 006
  const [open, setOpen] = useState(null) // lead em edição ({} = novo)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const load = useCallback(async () => {
    try {
      const [s, l, a, m, h] = await Promise.all([
        run(db.from('crm_stages').select('*').order('position')),
        run(db.from('crm_leads').select('*').order('next_date', { nullsFirst: false }).order('id')),
        run(db.from('crm_activities').select('lead_id,note,created_at').order('id', { ascending: false })),
        run(db.from('crm_messages').select('*').order('id')).catch(() => null), // sem o script 004, o resto continua
        run(db.from('crm_stage_history').select('lead_id,stage_id,entered_at').order('entered_at', { ascending: false })).catch(() => null), // idem, script 006
      ])
      setStages(s); setLeads(l); setActivities(a); setMessages(m); setHistory(h); setError('')
    } catch (e) { setError(e.message) }
  }, [])
  // recarrega ao voltar para a aba: a extensão pode ter mudado algo
  useEffect(() => {
    load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [load])

  // muda na tela na hora e desfaz se o banco recusar
  async function patch(lead, values, message) {
    const before = Object.fromEntries(Object.keys(values).map((k) => [k, lead[k]]))
    const apply = (v) => setLeads((list) => list.map((l) => (l.id === lead.id ? { ...l, ...v } : l)))
    apply(values)
    try {
      await run(db.from('crm_leads').update(values).eq('id', lead.id).select().single())
      setError('')
      if (message) setToast({ message, undo: () => patch({ ...lead, ...values }, before) })
      load()
    } catch (e) { apply(before); setError(e.message) }
  }

  // contato feito: registra e já deixa a próxima cobrança marcada
  async function done(lead) {
    const [entry, sent] = openStages(stages)
    const values = { next_date: inDays(3), next_action: 'Cobrar resposta' }
    try {
      if (lead.stage_id === entry.id && sent) values.stage_id = sent.id
      else await run(db.from('crm_activities').insert({ lead_id: lead.id, note: 'Follow-up feito' }))
      await patch(lead, values, `${lead.company}: feito. Volta para a fila em 3 dias`)
    } catch (e) { setError(e.message) }
  }

  const closeForm = useCallback(() => setOpen(null), [])
  const clearToast = useCallback(() => setToast(null), [])

  const q = search.trim().toLowerCase()
  const shown = leads.filter((l) => !q || [l.company, l.contact, l.phone, l.city, l.niche, ...(l.tags || [])].join(' ').toLowerCase().includes(q))

  return (
    <div className="app">
      <header className="top">
        <strong className="logo">Leads</strong>
        <nav className="seg">
          {[['inicio', 'Início'], ['prospeccao', 'Prospecção'], ['funil', 'Funil'], ['clientes', 'Clientes'], ['mensagens', 'Mensagens'], ['etapas', 'Etapas']].map(([k, n]) => (
            <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{n}</button>
          ))}
        </nav>
        <input type="search" aria-label="Buscar" placeholder="Buscar empresa, contato, telefone…" value={search}
          onChange={(e) => setSearch(e.target.value)} />
        <button className="primary" onClick={() => setOpen({})} disabled={!stages?.length}>+ Novo lead</button>
        <button className="ghost" onClick={() => db.auth.signOut()}>Sair</button>
      </header>
      {error && <p className="error banner">{error}</p>}
      {stages && !stages.length && <p className="center">Nenhuma etapa visível. Seu usuário foi liberado com o script 002?</p>}
      <main>
        {!stages && !error && <p className="center">Carregando…</p>}
        {!!stages?.length && tab === 'inicio' && (
          <Home leads={leads} stages={stages} activities={activities} matches={q ? shown : null} onOpen={setOpen}
            patch={patch} done={done} onBoard={() => setTab('funil')} onNew={() => setOpen({})} />
        )}
        {!!stages?.length && tab === 'prospeccao' && (
          <Prospect leads={leads} shown={shown} stages={stages} messages={messages} onOpen={setOpen} done={done}
            onNew={() => setOpen({})} onImported={(message) => { setToast({ message }); load() }} />
        )}
        {stages && tab === 'funil' && <Board leads={shown} stages={stages} history={history} onOpen={setOpen} patch={patch} />}
        {!!stages?.length && tab === 'clientes' && <Clients leads={shown} stages={stages} history={history} onOpen={setOpen} />}
        {stages && tab === 'mensagens' && <Messages messages={messages} stages={stages} reload={load} />}
        {stages && tab === 'etapas' && <Stages stages={stages} leads={leads} reload={load} />}
      </main>
      {open && (
        <LeadForm lead={open} stages={stages} tags={allTags(leads)} onClose={closeForm}
          onSaved={(_row, message) => { setOpen(null); setToast({ message }); load() }} />
      )}
      <Toast toast={toast} onDone={clearToast} />
    </div>
  )
}
