import { db, run } from '../src/db.js'
import { createCore } from './core.js'

const core = createCore({
  db,
  run,
  tabs: chrome.tabs,
  windows: chrome.windows,
  store: {
    get: async (k) => (await chrome.storage.local.get(k))[k],
    set: (values) => chrome.storage.local.set(values),
  },
})

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })

// pedidos de "abordar este número": o painel lateral lê de chrome.storage, inclusive se ainda estiver abrindo
function approach(tab, request) {
  chrome.sidePanel.open({ windowId: tab.windowId }) // o Chrome só aceita se vier direto do clique ou atalho
  chrome.storage.local.set({ approach: { ...request, at: Date.now() } })
}

// links wa.me e api.whatsapp.com carregam o número completo, com país
function linkNumber(link) {
  const url = new URL(link)
  return '+' + (url.searchParams.get('phone') || url.pathname).replace(/\D/g, '')
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'selection', title: 'Abordar no WhatsApp: %s', contexts: ['selection'] })
    chrome.contextMenus.create({
      id: 'link', title: 'Abordar no WhatsApp', contexts: ['link'],
      targetUrlPatterns: ['https://wa.me/*', 'https://api.whatsapp.com/send*'],
    })
  })
})
chrome.contextMenus.onClicked.addListener((info, tab) => {
  approach(tab, { text: info.menuItemId === 'link' ? linkNumber(info.linkUrl) : info.selectionText })
})
// o atalho não lê a área de transferência aqui: o painel faz isso, e só guarda se for um telefone
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'approach-copied') approach(tab, { clipboard: true })
})

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'crm:open') {
    chrome.sidePanel.open({ tabId: sender.tab.id }) // o Chrome só aceita se vier direto do clique
    chrome.storage.local.set({ openLead: msg.id ?? null })
    return
  }
  const action = core[msg?.type?.slice(4)]
  if (!action) return
  if (!db) return reply({ error: 'Extensão gerada sem o arquivo .env.' })
  action(msg).then((data) => reply({ data }), (e) => reply({ error: e.message }))
  return true // resposta assíncrona
})
