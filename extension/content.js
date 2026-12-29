// Lê a conversa e desenha os selos do CRM por cima do WhatsApp Web.
// Nunca envia nada. Só clica para abrir a conversa que você pediu no Conversar, e escreve na caixa de texto.
import { cleanTitle, titlePhone, matchLead, openStages, dueInfo, textOn, fillMessage, sortMessages, samePhone, waLink } from '../src/util.js'

// ícones de tique que só aparecem em mensagens suas
const TICKS = [
  '[data-icon="msg-check"]', '[data-icon^="msg-dblcheck"]', '[data-icon="msg-time"]',
  '[data-icon="status-check"]', '[data-icon^="status-dblcheck"]', '[data-icon="status-time"]',
  '[data-testid="msg-check"]', '[data-testid="msg-dblcheck"]',
]
const ROW_SENT = TICKS.join(',')
const CHAT_SENT = ['.message-out', '[data-id^="true_"]', ...TICKS].map((s) => '#main ' + s).join(',')
const ROWS = '#pane-side [role="listitem"], #pane-side [role="row"]'

let state = null
let menu = null
let queued = false
let bar = null
let selecting = false
const picked = new Map() // nome da conversa -> contato marcado (a lista recicla as linhas ao rolar)
const asked = new Set()

const headerName = (header) => header?.querySelector('span[dir="auto"]') || header?.querySelector('span[title]')
const rowName = (row) => row.querySelector('span[dir="auto"][title]') || row.querySelector('span[title]')

function readChat() {
  const title = cleanTitle(headerName(document.querySelector('#main header'))?.textContent)
  if (!title) return null
  const ids = [...document.querySelectorAll('#main [data-id]')].map((n) => n.getAttribute('data-id'))
  if (ids.some((id) => id.includes('@g.us'))) return { title, group: true }
  let digits = titlePhone(title)
  if (!digits) {
    for (const id of ids) {
      const m = id.match(/^(?:true|false)_(\d{10,15})@c\.us/)
      if (m) { digits = m[1]; break }
    }
  }
  return { title, phone: digits ? '+' + digits : null, sent: !!document.querySelector(CHAT_SENT) }
}

function rowContact(row) {
  const title = cleanTitle(rowName(row)?.textContent)
  if (!title) return null
  const digits = titlePhone(title)
  return { title, phone: digits ? '+' + digits : null, sent: !!row.querySelector(ROW_SENT) }
}

async function send(type, data) {
  if (!chrome.runtime?.id) return stop() // extensão recarregada: esta cópia ficou órfã
  const r = await chrome.runtime.sendMessage({ type: 'crm:' + type, ...data })
  if (r?.error) throw new Error(r.error)
  return r?.data
}

async function refresh() {
  try {
    const next = await send('state')
    if (next) { state = next; render() }
  } catch (e) { console.warn('CRM de Leads:', e.message) }
}

// ---------- montagem ----------
function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(Boolean))
  return node
}
const colored = (node, color) => {
  node.style.setProperty('--c', color)
  node.style.setProperty('--t', textOn(color))
  return node
}
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text }
const stageOf = (lead) => state.stages.find((s) => s.id === lead.stage_id)
const leadFor = (contact) => matchLead(contact.title, contact.phone, state)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
// o WhatsApp escuta o teclado na página inteira; o que for digitado nos controles fica neles
const keepKeys = (node) => { for (const type of ['keydown', 'keyup', 'keypress']) node.addEventListener(type, (e) => e.stopPropagation()) }

function toast(text, action, time = 5000) {
  document.querySelector('.crm-toast')?.remove()
  const box = h('div', { className: 'crm-toast' }, h('span', { textContent: text }),
    action && h('button', { type: 'button', textContent: action.label, onclick: () => { action.run(); box.remove() } }))
  document.body.append(box)
  setTimeout(() => box.remove(), time)
}

async function attempt(fn) {
  try { await fn(); await refresh() } catch (e) { toast(e.message); await refresh() }
}

async function autoSent(lead) {
  if (asked.has(lead.id) || lead.stage_id !== openStages(state.stages)[0]?.id) return
  asked.add(lead.id)
  try {
    const stage = await send('sent', { id: lead.id })
    if (stage) { toast(`${lead.company}: movido para ${stage}`); await refresh() }
  } catch (e) { asked.delete(lead.id); toast(e.message) }
}

// ---------- menus ----------
function closeMenu() { menu?.remove(); menu = null }

function openMenu(anchor, children) {
  closeMenu()
  menu = h('div', { className: 'crm-menu' }, ...children)
  keepKeys(menu)
  document.body.append(menu)
  const r = anchor.getBoundingClientRect()
  const above = r.bottom + 6 + menu.offsetHeight > window.innerHeight // perto da caixa de texto, abre para cima
  menu.style.top = (above ? Math.max(8, r.top - 6 - menu.offsetHeight) : r.bottom + 6) + 'px'
  menu.style.transformOrigin = above ? 'bottom left' : 'top left'
  menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px'
}

const item = (textContent, onclick, props) => h('button', { type: 'button', textContent, onclick, ...props })
const heading = (textContent) => h('p', { textContent })
const stageItem = (stage, onclick, current) =>
  colored(item(stage.name, onclick, { className: current ? 'crm-dot crm-current' : 'crm-dot' }), stage.color)

function leadMenu(anchor, lead) {
  openMenu(anchor, [
    heading('Mover para'),
    ...state.stages.map((s) => stageItem(s, () => {
      closeMenu()
      if (s.id !== lead.stage_id) attempt(async () => { await send('move', { id: lead.id, stage_id: s.id }); toast(`${lead.company} → ${s.name}`) })
    }, s.id === lead.stage_id)),
    heading('Lembrar de cobrar'),
    h('div', { className: 'crm-row' }, ...[['Amanhã', 1], ['3 dias', 3], ['1 semana', 7]].map(([label, days]) =>
      item(label, () => {
        closeMenu()
        attempt(async () => {
          await send('schedule', { id: lead.id, days, action: lead.next_action ? undefined : 'Cobrar resposta' })
          toast(`Lembrete marcado: ${label.toLowerCase()}`)
        })
      }))),
    item('Abrir ficha completa', () => { closeMenu(); send('open', { id: lead.id }) }, { className: 'crm-link' }),
  ])
}

// adiciona a conversa aberta; sem etapa escolhida vale o padrão
function addChat(stage_id) {
  const chat = readChat() // as mensagens podem ter carregado depois do botão
  return attempt(async () => {
    const { added } = await send('add', { contacts: [chat], stage_id })
    if (!added.length) return toast('Esse número já era um lead: conversa vinculada')
    const where = state.stages.find((s) => s.id === added[0].stage_id)?.name
    toast(`${chat.title} adicionado em ${where}`, { label: 'Abrir ficha', run: () => send('open', { id: added[0].id }) })
  })
}

function addMenu(anchor, title) {
  const list = h('div', { className: 'crm-list' })
  const search = h('input', { type: 'search', placeholder: 'Buscar lead…' })
  const fill = () => {
    const q = search.value.trim().toLowerCase()
    const found = state.leads.filter((l) => [l.company, l.contact, l.phone].join(' ').toLowerCase().includes(q)).slice(0, 5)
    list.replaceChildren(...found.map((l) => item(l.company, () => {
      closeMenu()
      attempt(async () => { await send('link', { title, id: l.id }); toast(`Conversa vinculada a ${l.company}`) })
    })))
    if (!found.length) list.append(heading('Nenhum lead encontrado'))
  }
  search.oninput = fill
  fill()
  openMenu(anchor, [
    heading('Adicionar direto na etapa'),
    ...state.stages.map((s) => stageItem(s, () => { closeMenu(); addChat(s.id) })),
    heading('Ou vincular a um lead que já existe'), search, list,
  ])
}

// ---------- seleção de vários contatos ----------
function setSelecting(value) {
  selecting = value
  if (!value) picked.clear()
  closeMenu()
  document.querySelector('#pane-side')?.classList.toggle('crm-picking', value)
  render()
}

function buildBar() {
  const count = h('strong')
  const select = h('select', { ariaLabel: 'Etapa', onchange: () => render() })
  const apply = async (button, fn) => {
    button.disabled = true
    await attempt(async () => { await fn(Number(select.value) || undefined); setSelecting(false) })
  }
  const add = item('', () => apply(add, async (stage_id) => {
    const contacts = [...picked.values()].filter((c) => !leadFor(c))
    const { added } = await send('add', { contacts, stage_id })
    toast(plural(added.length, 'lead adicionado', 'leads adicionados'))
  }), { className: 'crm-add' })
  const move = item('', () => apply(move, async (stage_id) => {
    const ids = [...new Set([...picked.values()].map((c) => leadFor(c)?.id).filter(Boolean))]
    await send('moveMany', { ids, stage_id })
    toast(`${plural(ids.length, 'lead movido', 'leads movidos')} para ${state.stages.find((s) => s.id === stage_id).name}`)
  }))
  const all = item('Todos da tela', () => {
    for (const row of document.querySelectorAll(ROWS)) {
      const contact = rowContact(row)
      if (contact && !row.querySelector('[data-icon*="group"]')) picked.set(contact.title, contact)
    }
    render()
  }, { className: 'crm-text' })
  const start = item('Selecionar vários', () => setSelecting(true), { className: 'crm-start' })
  const body = h('div', { className: 'crm-bar-body' },
    h('div', { className: 'crm-bar-row' }, count, all, item('✕', () => setSelecting(false), { className: 'crm-text', title: 'Sair da seleção (Esc)' })),
    select,
    h('small', { textContent: 'Padrão: quem já recebeu mensagem sua entra em “Mensagem enviada”.' }),
    h('div', { className: 'crm-bar-row' }, add, move))
  const node = h('div', { className: 'crm-bar' }, start, body)
  keepKeys(node)
  document.body.append(node)
  return Object.assign(node, { parts: { count, select, add, move, start, body } })
}

function renderSelection() {
  const pane = document.querySelector('#pane-side')
  if (!pane || !state.loggedIn) { bar?.remove(); bar = null; return }

  for (const row of document.querySelectorAll(ROWS)) {
    const contact = selecting && rowContact(row)
    row.classList.toggle('crm-selectable', !!contact)
    row.classList.toggle('crm-selected', !!contact && picked.has(contact.title))
  }

  if (!bar?.isConnected) bar = buildBar()
  const { count, select, add, move, start, body } = bar.parts
  start.hidden = selecting
  body.hidden = !selecting
  bar.classList.toggle('crm-open', selecting)

  const sig = state.stages.map((s) => s.id + s.name).join()
  if (select.dataset.sig !== sig) {
    select.dataset.sig = sig
    select.replaceChildren(h('option', { value: '', textContent: 'Etapa padrão' }),
      ...state.stages.map((s) => h('option', { value: String(s.id), textContent: s.name })))
  }

  const contacts = [...picked.values()]
  const existing = contacts.filter(leadFor).length
  setText(count, plural(contacts.length, 'selecionado', 'selecionados'))
  setText(add, `Adicionar ${contacts.length - existing}`)
  setText(move, `Mover ${existing}`)
  add.disabled = contacts.length === existing
  move.disabled = !existing || !select.value
  move.title = select.value ? '' : 'Escolha a etapa para mover'

  const r = pane.getBoundingClientRect()
  bar.style.left = r.left + 10 + 'px'
  bar.style.width = selecting ? r.width - 20 + 'px' : 'auto'
  bar.style.bottom = Math.max(10, window.innerHeight - r.bottom + 10) + 'px'
}

// enquanto seleciona, clicar numa linha marca em vez de abrir a conversa
function pick(e) {
  if (!selecting) return
  const row = e.target.closest?.(ROWS)
  if (!row) return
  e.preventDefault()
  e.stopPropagation()
  const contact = e.type === 'click' && rowContact(row)
  if (!contact) return
  if (picked.has(contact.title)) picked.delete(contact.title)
  else picked.set(contact.title, contact)
  render()
}

// ---------- mensagens prontas, acima da caixa de texto ----------
const composer = () => document.querySelector('#main footer [contenteditable="true"]')
const bare = (s) => (s || '').replace(/[^\p{L}\p{N}]/gu, '') // compara sem espaços, quebras ou emojis

// Só eventos de colar e de digitar texto: nada aqui aperta Enter, então nada é enviado.
async function write(text) {
  const box = composer()
  if (box) {
    box.focus()
    const data = new DataTransfer()
    data.setData('text/plain', text)
    const handled = !box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    if (!handled) text.split('\n').forEach((line, i) => {
      if (i) document.execCommand('insertLineBreak')
      if (line) document.execCommand('insertText', false, line)
    })
    await new Promise((r) => setTimeout(r, 250)) // o editor do WhatsApp atualiza logo depois
    if (bare(composer()?.textContent).includes(bare(text))) return true
  }
  try {
    await navigator.clipboard.writeText(text)
    toast('Não consegui escrever na caixa. A mensagem foi copiada: aperte Ctrl+V.')
  } catch { toast('Não consegui escrever na caixa de texto.') }
  return false
}

async function applyMessage(message) {
  closeMenu()
  const chat = readChat()
  if (!chat) return
  const { text, missing } = fillMessage(message.body, leadFor(chat) || { company: chat.title })
  if (await write(text) && missing.length) toast('Complete antes de enviar: ' + missing.map((m) => `{${m}}`).join(', '))
}

function renderQuick() {
  const footer = document.querySelector('#main footer')
  let row = document.querySelector('.crm-quick')
  const chat = footer && state.loggedIn && state.messages?.length ? readChat() : null
  if (!chat || chat.group) return row?.remove()

  const lead = leadFor(chat)
  const stageId = lead ? lead.stage_id : openStages(state.stages)[0]?.id
  const sorted = sortMessages(state.messages, stageId)
  const sig = JSON.stringify([chat.title, lead?.id, stageId, sorted.map((m) => [m.id, m.name, m.body, m.stage_id])])
  if (row?.dataset.sig === sig && row.parentElement === footer) return
  row?.remove()

  // para quem já é lead, as duas mais indicadas ficam a um clique
  const near = lead ? sorted.filter((m) => m.stage_id === stageId || m.stage_id == null).slice(0, 2) : []
  const all = item('Mensagens ▾', () => openMenu(all, [
    heading('Colocar na caixa de texto'),
    ...sorted.map((m) => item(m.name, () => applyMessage(m), { title: m.body })),
  ]))
  row = h('div', { className: 'crm-quick' }, all, ...near.map((m) => item(m.name, () => applyMessage(m), { title: m.body })))
  row.dataset.sig = sig
  row.addEventListener('mousedown', (e) => e.preventDefault()) // o cursor continua na caixa de texto
  footer.prepend(row)
}

// conversa que o painel mandou abrir: se o texto preparado está na caixa, é ela
function linkPending() {
  const p = state.pending
  if (!p || !bare(p.text) || Date.now() - p.at > 180000) return
  const chat = readChat()
  if (!chat || chat.group || !bare(composer()?.textContent).includes(bare(p.text))) return
  state.pending = null
  state.chats[chat.title] = p.id
  send('arrived', { title: chat.title }).catch(() => {})
}

// ---------- abrir conversa sem recarregar, pela tela "Nova conversa" ----------
const NEW_CHAT = ['[data-icon^="new-chat"]', '[aria-label="Nova conversa"]', '[aria-label="New chat"]',
  '[title="Nova conversa"]', '[title="New chat"]'].join()
const RESULTS = '[role="listitem"], [role="row"], [role="button"]'
const visible = (node) => node.getClientRects().length > 0
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const digits = (text) => (text || '').replace(/\D/g, '')
let opening = false
let lastOpen = null // até onde a última abertura chegou, sem nomes nem números

async function until(find, time = 4000) {
  for (const end = Date.now() + time; ; await wait(100)) {
    const found = find()
    if (found || Date.now() > end) return found
  }
}

// o WhatsApp reage ao apertar do mouse, não só ao clique
function press(node) {
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
    const Kind = type.startsWith('pointer') ? PointerEvent : MouseEvent
    node.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, button: 0 }))
  }
  node.click()
}

const fields = () => [...document.querySelectorAll('input, [contenteditable="true"]')]
  .filter((n) => !n.closest('#main, .crm-menu, .crm-bar') && !['checkbox', 'file', 'radio'].includes(n.type) && visible(n))

// linhas que surgiram com a tela "Nova conversa", fora da lista de conversas
function results(before) {
  const all = [...document.querySelectorAll(RESULTS)].filter((n) =>
    !before.has(n) && !n.closest('#pane-side, #main, .crm-menu, .crm-bar, .crm-toast') && rowName(n) && visible(n))
  return all.filter((n) => !all.some((other) => other !== n && other.contains(n)))
}

async function findChat(phone) {
  lastOpen = { etapa: 'botao' }
  const button = await until(() => {
    const node = document.querySelector(NEW_CHAT)
    return node && (node.closest('button, [role="button"]') || node)
  }, 2500)
  if (!button) return null

  const rows = new Set(document.querySelectorAll(RESULTS))
  const old = new Set(fields())
  press(button)
  lastOpen.etapa = 'busca'
  const search = await until(() => fields().find((n) => !old.has(n)), 2500)
  if (!search) return null
  lastOpen.campo = [search.tagName, search.getAttribute('aria-label')]
  search.focus()
  document.execCommand('selectAll')
  document.execCommand('insertText', false, '+' + phone)

  // os 8 últimos dígitos valem com ou sem o nono dígito
  const tail = phone.slice(-8)
  const typed = Date.now()
  lastOpen.etapa = 'resultado'
  const row = await until(() => {
    if (!digits(search.value ?? search.textContent).endsWith(tail)) return null
    const found = results(rows)
    lastOpen.linhas = found.length
    // contato salvo aparece só pelo nome: vale se a busca deixou um único resultado
    return found.find((n) => digits(n.textContent).includes(tail)) ||
      (Date.now() - typed > 1500 && found.length === 1 ? found[0] : null)
  }, 5000)
  if (!row) return null

  const name = cleanTitle(rowName(row).textContent)
  press(row)
  lastOpen.etapa = 'conversa'
  // só segue se o topo mostrar quem foi escolhido: o texto nunca vai para outra conversa
  return until(() => {
    const title = cleanTitle(headerName(document.querySelector('#main header'))?.textContent)
    return title && (title === name || digits(title).endsWith(tail)) ? title : null
  })
}

async function openChat({ phone, text }) {
  if (opening) return
  opening = true
  try {
    closeMenu()
    if (selecting) setSelecting(false)
    const title = await findChat(phone)
    if (!title) {
      // só volta se a tela "Nova conversa" chegou a abrir
      if (['busca', 'resultado'].includes(lastOpen.etapa))
        document.querySelector('[data-icon="back"], [aria-label="Voltar"], [aria-label="Back"]')?.closest('button, [role="button"], span')?.click()
      return toast('Não consegui abrir esse número pela busca. Ele pode não ter WhatsApp.',
        { label: 'Abrir recarregando', run: () => location.assign(waLink(phone, text)) }, 15000)
    }
    lastOpen = { etapa: 'ok' }
    const lead = state?.leads.find((l) => samePhone(l.phone, phone))
    if (lead && state.chats[title] !== lead.id) {
      state.chats[title] = lead.id
      send('link', { title, id: lead.id }).catch(() => {})
    }
    if (!text || !(await until(composer))) return
    await wait(400) // o rascunho da conversa volta para a caixa um instante depois
    const draft = composer()?.textContent || ''
    if (bare(draft).includes(bare(text))) return
    if (draft.trim()) return toast('Essa conversa já tem um rascunho: não mexi nele.')
    await write(text)
  } finally { opening = false }
}

// ---------- selos na lista de conversas ----------
function renderRows() {
  for (const row of document.querySelectorAll(ROWS)) {
    const name = rowName(row)
    const title = cleanTitle(name?.textContent)
    const lead = title && state.loggedIn ? matchLead(title, null, state) : null
    let badge = row.querySelector('.crm-badge')
    const stage = lead && stageOf(lead)
    if (!stage) { badge?.remove(); continue }

    const sig = stage.name + stage.color + (lead.next_date || '')
    if (!badge || badge.previousElementSibling !== name) {
      badge?.remove()
      badge = h('span', { className: 'crm-badge' })
      name.after(badge)
      name.parentElement.classList.add('crm-namewrap')
    }
    if (badge.dataset.sig !== sig) {
      badge.dataset.sig = sig
      badge.textContent = stage.name
      badge.title = 'CRM: ' + stage.name
      badge.classList.toggle('crm-late', dueInfo(lead.next_date)?.tone === 'late')
      colored(badge, stage.color)
    }
    if (row.querySelector(ROW_SENT)) autoSent(lead)
  }
}

// ---------- botão no topo da conversa ----------
function renderHeader() {
  const header = document.querySelector('#main header')
  if (!header) return
  let box = header.querySelector('.crm-box')
  const chat = readChat()
  if (!chat || chat.group) return box?.remove()

  const lead = state.loggedIn ? leadFor(chat) : null
  const stage = lead && stageOf(lead)
  if (lead) {
    // guarda o nome da conversa para o selo aparecer também na lista
    if (chat.phone && state.chats[chat.title] !== lead.id) {
      state.chats[chat.title] = lead.id
      send('link', { title: chat.title, id: lead.id }).catch(() => {})
    }
    if (chat.sent) autoSent(lead)
  }

  const due = lead && dueInfo(lead.next_date)
  const sig = JSON.stringify([chat.title, state.loggedIn, lead?.id, stage?.name, stage?.color, due?.label])
  if (box?.dataset.sig === sig) return
  if (!box) {
    box = h('div', { className: 'crm-box' })
    // sem isto, o clique também abriria os dados do contato
    for (const type of ['click', 'mousedown']) box.addEventListener(type, (e) => e.stopPropagation())
    header.insertBefore(box, header.lastElementChild)
  }
  box.dataset.sig = sig

  if (!state.loggedIn) {
    box.replaceChildren(item('Entrar no CRM', () => send('open'), { className: 'crm-add' }))
  } else if (stage) {
    const pill = colored(item(stage.name + ' ▾', () => leadMenu(pill, lead), { className: 'crm-pill crm-dot' }), stage.color)
    box.replaceChildren(pill, ...(due ? [h('span', { className: 'crm-due crm-' + due.tone, textContent: due.label })] : []))
  } else {
    const add = item('+ Adicionar lead', () => {
      add.disabled = true
      add.textContent = 'Adicionando…'
      addChat().then(() => { if (add.isConnected) { add.disabled = false; add.textContent = '+ Adicionar lead' } })
    }, { className: 'crm-add' })
    const more = item('▾', () => addMenu(more, chat.title), { className: 'crm-more', title: 'Escolher a etapa ou vincular a um lead' })
    box.replaceChildren(add, more)
  }
}

function render() {
  if (!state) return
  linkPending()
  renderRows()
  renderHeader()
  renderQuick()
  renderSelection()
}

// estrutura da página sem nomes, números ou mensagens, para consertar quando o WhatsApp mudar
function diagnose() {
  const count = (s) => document.querySelectorAll(s).length
  const icons = [...document.querySelectorAll('[data-icon]')].map((n) => n.getAttribute('data-icon'))
  const ids = [...document.querySelectorAll('#main [data-id]')].slice(-3).map((n) => n.getAttribute('data-id').replace(/[0-9A-F]{5,}/gi, 'X'))
  return {
    versao: chrome.runtime.getManifest?.().version,
    lista: { listitem: count('#pane-side [role="listitem"]'), row: count('#pane-side [role="row"]'), nomes: count('#pane-side span[title]'), selos: count('.crm-badge') },
    conversa: { header: count('#main header'), nome: !!headerName(document.querySelector('#main header')), enviadas: count('#main .message-out'), recebidas: count('#main .message-in'), botao: count('.crm-box') },
    caixa: { rodape: count('#main footer'), editor: count('#main footer [contenteditable="true"]'), mensagens: count('.crm-quick') },
    novaConversa: { botao: count(NEW_CHAT), ultima: lastOpen },
    formatoIds: ids,
    icones: [...new Set(icons)].sort(),
  }
}

// ---------- ligação ----------
function schedule() {
  if (queued) return
  queued = true
  setTimeout(() => { queued = false; render() }, 200)
}
const observer = new MutationObserver(schedule)
const timer = setInterval(() => { if (!document.hidden) refresh() }, 30000)

function stop() {
  observer.disconnect()
  clearInterval(timer)
  closeMenu()
  selecting = false
  document.querySelectorAll('.crm-box, .crm-badge, .crm-bar, .crm-quick').forEach((n) => n.remove())
  document.querySelectorAll('.crm-selectable, .crm-picking').forEach((n) => n.classList.remove('crm-selectable', 'crm-selected', 'crm-picking'))
}

observer.observe(document.body, { childList: true, subtree: true, characterData: true })
window.addEventListener('resize', schedule)
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
document.addEventListener('pointerdown', (e) => {
  if (menu && !menu.contains(e.target) && !e.target.closest?.('.crm-box, .crm-quick')) closeMenu()
}, true)
for (const type of ['pointerdown', 'mousedown', 'mouseup', 'pointerup', 'click', 'dblclick', 'contextmenu'])
  window.addEventListener(type, pick, true)
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || (!menu && !selecting)) return
  e.stopPropagation() // Esc fecha o menu ou a seleção, não a conversa
  if (menu) closeMenu()
  else setSelecting(false)
}, true)
chrome.storage.onChanged.addListener((changes) => {
  if (Object.keys(changes).some((k) => k === 'rev' || k.startsWith('sb-'))) refresh()
})
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg === 'crm:chat') reply(readChat())
  if (msg === 'crm:diag') reply(diagnose())
  if (msg?.type === 'crm:openChat') { reply(true); openChat(msg) }
})
refresh()
