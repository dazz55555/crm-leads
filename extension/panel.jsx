import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useState } from 'react'
import { db, normalizePhone, findPhone, matchLead, openStages, today } from '../src/db.js'
import { StageChips, DateChips, Due, Dot, Toast, waLink } from '../src/ui.jsx'
import LeadForm from '../src/LeadForm.jsx'
import Approach, { readClipboard } from './Approach.jsx'
import '../src/style.css'

// quem grava no banco é o serviço em segundo plano (core.js)
async function send(type, data) {
  const r = await chrome.runtime.sendMessage({ type: 'crm:' + type, ...data })
  if (r?.error) throw new Error(r.error)
  return r?.data
}
const whatsappTab = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab?.url?.startsWith('https://web.whatsapp.com/') ? tab : null
}
// abre a conversa na aba do WhatsApp que já existe, sem criar outra
async function goTo(phone, text) {
  const tab = (await whatsappTab()) || (await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' }))[0]
  const url = waLink(phone, text)
  if (tab) await chrome.tabs.update(tab.id, { url, active: true })
  else await chrome.tabs.create({ url })
}

function Root() {
  const [session, setSession] = useState(undefined)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!db) return
    db.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = db.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  if (!db) return <p className="center">Preencha o arquivo <code>.env</code> e gere a extensão de novo.</p>
  if (session === undefined) return <p className="center">Carregando…</p>
  if (session) return <Panel />
  async function login(e) {
    e.preventDefault()
    const f = new FormData(e.target)
    const { error } = await db.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') })
    if (error) setError('Não foi possível entrar: ' + error.message)
  }
  return (
    <form className="login" onSubmit={login}>
      <h1>CRM de Leads</h1>
      <label>E-mail<input name="email" type="email" required /></label>
      <label>Senha<input name="password" type="password" required /></label>
      <button className="primary">Entrar</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

// conversa aberta na aba atual do WhatsApp Web
function useChat() {
  const [chat, setChat] = useState({ status: 'fora' })
  useEffect(() => {
    let alive = true
    async function poll() {
      let next = { status: 'fora' }
      try {
        const tab = await whatsappTab()
        if (tab) {
          next = { status: 'recarregar' }
          const c = await chrome.tabs.sendMessage(tab.id, 'crm:chat')
          next = c ? { status: 'ok', ...c } : { status: 'vazio' }
        }
      } catch { /* aba aberta antes da instalação */ }
      if (alive) setChat((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    poll()
    const t = setInterval(poll, 1500)
    return () => { alive = false; clearInterval(t) }
  }, [])
  return chat
}

function Panel() {
  const chat = useChat()
  const [tab, setTab] = useState('conversa')
  const [data, setData] = useState(null)
  const [open, setOpen] = useState(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)
  const [request, setRequest] = useState(null) // número vindo do menu do botão direito ou do atalho

  useEffect(() => {
    async function takeRequest() {
      const { approach } = await chrome.storage.local.get('approach')
      if (!approach) return
      await chrome.storage.local.remove('approach')
      if (Date.now() - approach.at > 300000) return // pedido velho, de antes do login
      // o texto copiado não é guardado: daqui só sai o telefone
      setRequest({ at: approach.at, phone: findPhone(approach.clipboard ? readClipboard() : approach.text) })
      setTab('abordar')
    }
    const onChange = (changes) => { if (changes.approach) takeRequest() }
    chrome.storage.onChanged.addListener(onChange)
    takeRequest()
    return () => chrome.storage.onChanged.removeListener(onChange)
  }, [])

  const load = useCallback(async () => {
    try {
      const next = await send('state')
      if (next?.loggedIn) { setData(next); setError('') }
    } catch (e) { setError(e.message) }
  }, [])
  const act = useCallback(async (type, payload, message) => {
    try {
      const result = await send(type, payload)
      await load()
      if (message) setToast({ message })
      return result
    } catch (e) { setError(e.message) }
  }, [load])

  useEffect(() => { load() }, [load, chat.title])
  useEffect(() => {
    // o botão "Abrir ficha" do WhatsApp deixa o pedido no armazenamento
    async function openRequested() {
      const { openLead } = await chrome.storage.local.get('openLead')
      if (!openLead) return
      await chrome.storage.local.remove('openLead')
      const next = await send('state')
      const lead = next.leads.find((l) => l.id === openLead)
      if (lead) { setData(next); setOpen(lead) }
    }
    const onChange = (changes) => {
      if (changes.openLead) openRequested()
      if (changes.rev) load()
    }
    chrome.storage.onChanged.addListener(onChange)
    openRequested()
    return () => chrome.storage.onChanged.removeListener(onChange)
  }, [load])

  const closeForm = useCallback(() => setOpen(null), [])
  const clearToast = useCallback(() => setToast(null), [])

  async function approachNumber(payload) {
    const result = await act('prospect', payload)
    if (!result) return
    await goTo(payload.phone, payload.text)
    setRequest({ at: Date.now() }) // limpa o formulário para o próximo
    setTab('conversa')
    setToast({ message: result.isNew ? 'Lead criado. Confira a mensagem no WhatsApp.' : 'Conversa aberta. Confira a mensagem.' })
  }

  async function copyDiagnostic() {
    try {
      const tab = await whatsappTab()
      const info = await chrome.tabs.sendMessage(tab.id, 'crm:diag')
      await navigator.clipboard.writeText(JSON.stringify(info, null, 2))
      setToast({ message: 'Diagnóstico copiado' })
    } catch { setError('Abra o WhatsApp Web e recarregue a página antes de copiar o diagnóstico.') }
  }

  if (!data) return <p className="center">{error || 'Carregando…'}</p>
  const { stages, leads } = data
  if (!stages.length) return <p className="center">Nenhuma etapa visível. Seu usuário foi liberado com o script 002?</p>

  const view = { ...data, chat, act, onOpen: setOpen }
  return (
    <>
      <header className="top">
        <nav className="seg">
          {[['conversa', 'Conversa'], ['abordar', 'Abordar'], ['funil', 'Funil']].map(([k, n]) => (
            <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{n}</button>
          ))}
        </nav>
        <button className="ghost" onClick={() => db.auth.signOut()}>Sair</button>
      </header>
      {error && <p className="error banner">{error}</p>}
      <main>
        {tab === 'conversa' && <Conversation key={chat.title} {...view} />}
        {tab === 'abordar' && <Approach key={request?.at || 0} request={request} {...view} onApproach={approachNumber} />}
        {tab === 'funil' && <Funnel {...view} />}
      </main>
      <div className="foot">
        <button className="ghost small" onClick={copyDiagnostic} title="Sem nomes, números ou mensagens">Selo não apareceu? Copiar diagnóstico</button>
      </div>
      {open && (
        <LeadForm key={open.id || 'novo'} lead={open} stages={stages} onClose={closeForm}
          onSaved={async (row, message) => {
            setOpen(null)
            if (row && !open.id && open.chatTitle) await send('link', { title: open.chatTitle, id: row.id })
            await chrome.storage.local.set({ rev: Date.now() })
            setToast({ message })
          }} />
      )}
      <Toast toast={toast} onDone={clearToast} />
    </>
  )
}

function Conversation({ chat, leads, chats, stages, act, onOpen }) {
  const [adding, setAdding] = useState(false)
  const [choice, setChoice] = useState('') // vazio = etapa padrão
  if (chat.status === 'fora') return (
    <div className="box">
      <p>Abra o WhatsApp Web nesta aba para ver o lead da conversa.</p>
      <button className="primary" onClick={() => chrome.tabs.create({ url: 'https://web.whatsapp.com/' })}>Abrir WhatsApp Web</button>
    </div>
  )
  if (chat.status === 'recarregar') return (
    <div className="box">
      <p>Recarregue o WhatsApp Web para a extensão começar a funcionar nesta aba.</p>
      <button className="primary" onClick={async () => chrome.tabs.reload((await whatsappTab()).id)}>Recarregar</button>
    </div>
  )
  if (chat.status === 'vazio') return <p className="center">Abra uma conversa.</p>
  if (chat.group) return <p className="center"><b>{chat.title}</b> é um grupo. O CRM só registra conversas individuais.</p>

  const lead = matchLead(chat.title, chat.phone, { leads, chats })
  if (lead) {
    const move = (stage_id) => stage_id !== lead.stage_id &&
      act('move', { id: lead.id, stage_id }, `Movido para ${stages.find((s) => s.id === stage_id).name}`)
    return (
      <div className="box">
        <div>
          <h2>{lead.company}</h2>
          <small>{[chat.title !== lead.company && chat.title, lead.phone].filter(Boolean).join(' · ')}</small>
        </div>
        <fieldset>
          <legend>Etapa</legend>
          <StageChips stages={stages} value={lead.stage_id} onChange={move} />
        </fieldset>
        <fieldset>
          <legend>Próximo passo</legend>
          {(lead.next_action || lead.next_date) && <p className="sub"><Due date={lead.next_date} />{lead.next_action}</p>}
          <DateChips value={lead.next_date} onChange={(date) => act('schedule', {
            id: lead.id, days: Math.round((new Date(date) - new Date(today())) / 864e5),
            action: lead.next_action ? undefined : 'Cobrar resposta',
          }, 'Lembrete marcado')} />
        </fieldset>
        <button className="primary wide" onClick={() => onOpen(lead)}>Abrir ficha e histórico</button>
        {chats[chat.title] === lead.id && (
          <button className="ghost small" onClick={() => act('link', { title: chat.title }, 'Conversa desvinculada')}>Não é este lead</button>
        )}
      </div>
    )
  }

  const [first, second] = openStages(stages)
  const stage = (chat.sent && second) || first || stages[0]
  const target = stages.find((s) => s.id === Number(choice)) || stage
  const draft = { phone: normalizePhone(chat.phone) || '', company: chat.title.startsWith('+') ? '' : chat.title, stage_id: target.id, chatTitle: chat.title }
  return (
    <div className="box">
      <div>
        <h2>{chat.title}</h2>
        <small>Ainda não é um lead.</small>
      </div>
      <label>Entra na etapa
        <select value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">Padrão: {stage.name}{chat.sent ? ' (você já escreveu)' : ''}</option>
          {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <button className="primary wide" disabled={adding} onClick={async () => {
        setAdding(true)
        await act('add', { contacts: [{ title: chat.title, phone: chat.phone, sent: chat.sent }], stage_id: Number(choice) || undefined }, `Adicionado em ${target.name}`)
        setAdding(false)
      }}>{adding ? 'Adicionando…' : '+ Adicionar como lead'}</button>
      <button onClick={() => onOpen(draft)}>Preencher a ficha antes</button>
      {leads.length > 0 && (
        <label>Já está cadastrado? Vincule a conversa
          <select value="" onChange={(e) => act('link', { title: chat.title, id: Number(e.target.value) }, 'Conversa vinculada')}>
            <option value="">Escolha o lead…</option>
            {[...leads].sort((a, b) => a.company.localeCompare(b.company)).map((l) => <option key={l.id} value={l.id}>{l.company}</option>)}
          </select>
        </label>
      )}
    </div>
  )
}

function Funnel({ leads, stages, act, onOpen }) {
  const [picked, setPicked] = useState(() => new Set())
  const [target, setTarget] = useState('')
  const ids = leads.filter((l) => picked.has(l.id)).map((l) => l.id)
  const toggle = (list, on) => setPicked((old) => {
    const next = new Set(old)
    for (const l of list) on ? next.add(l.id) : next.delete(l.id)
    return next
  })

  async function moveAll() {
    const stage = stages.find((s) => s.id === Number(target))
    await act('moveMany', { ids, stage_id: stage.id }, `${ids.length === 1 ? '1 lead movido' : ids.length + ' leads movidos'} para ${stage.name}`)
    setPicked(new Set()); setTarget('')
  }

  return (
    <>
      {stages.map((s) => {
        const list = leads.filter((l) => l.stage_id === s.id)
        const all = list.length > 0 && list.every((l) => picked.has(l.id))
        return (
          <div className="box" key={s.id}>
            <details>
              <summary><Dot color={s.color} />{s.name} <span className="muted">{list.length}</span></summary>
              {list.length > 1 && <button className="ghost small" onClick={() => toggle(list, !all)}>{all ? 'Desmarcar todos' : 'Selecionar todos'}</button>}
              {list.map((l) => (
                <div className="mini" key={l.id}>
                  <div className="row">
                    <input type="checkbox" aria-label={'Selecionar ' + l.company} checked={picked.has(l.id)} onChange={(e) => toggle([l], e.target.checked)} />
                    <button className="open" onClick={() => onOpen(l)}>
                      <b>{l.company}</b>
                      {l.next_action && <span className="sub">{l.next_action}</span>}
                      <Due date={l.next_date} />
                    </button>
                  </div>
                  <div className="row">
                    <select aria-label={'Etapa de ' + l.company} value={l.stage_id}
                      onChange={(e) => act('move', { id: l.id, stage_id: Number(e.target.value) })}>
                      {stages.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                    {l.phone && <button className="small" onClick={() => goTo(l.phone)}>Conversar</button>}
                  </div>
                </div>
              ))}
              {!list.length && <p className="muted mini">Nenhum lead aqui.</p>}
            </details>
          </div>
        )
      })}
      {ids.length > 0 && (
        <div className="box bulk">
          <div className="row">
            <strong>{ids.length === 1 ? '1 selecionado' : ids.length + ' selecionados'}</strong>
            <button className="ghost small" onClick={() => setPicked(new Set())}>Limpar</button>
          </div>
          <div className="row">
            <select aria-label="Mover para" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Mover para…</option>
              {stages.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button className="primary" disabled={!target} onClick={moveAll}>Mover</button>
          </div>
        </div>
      )}
    </>
  )
}

createRoot(document.getElementById('root')).render(<Root />)
