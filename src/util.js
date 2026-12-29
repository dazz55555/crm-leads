// Regras compartilhadas entre o painel, a extensão e o serviço em segundo plano.

// só dígitos; números brasileiros sem DDI ganham o 55
export function normalizePhone(raw) {
  const d = (raw || '').replace(/\D/g, '')
  if (!d) return null
  if (!raw.trim().startsWith('+') && (d.length === 10 || d.length === 11)) return '55' + d
  return d
}
export const validPhone = (p) => (p && p.length >= 10 && p.length <= 15 ? p : null)

// o WhatsApp às vezes omite o 9º dígito de celulares brasileiros
const phoneKey = (p) => (p || '').replace(/^(55\d\d)9(\d{8})$/, '$1$2')
export const samePhone = (a, b) => !!a && !!b && phoneKey(a) === phoneKey(b)

export function inDays(n) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA') // AAAA-MM-DD local
}
export const today = () => inDays(0)

export const QUICK_DATES = [['Hoje', 0], ['Amanhã', 1], ['3 dias', 3], ['1 semana', 7]]

export function dueInfo(date) {
  if (!date) return null
  const [, m, d] = date.split('-')
  if (date < today()) return { tone: 'late', label: `Atrasado · ${d}/${m}` }
  if (date === today()) return { tone: 'now', label: 'Hoje' }
  if (date === inDays(1)) return { tone: 'soon', label: 'Amanhã' }
  return { tone: 'soon', label: `${d}/${m}` }
}

// 1ª etapa em andamento = a abordar; 2ª = quem você já mandou mensagem
export const openStages = (stages) =>
  stages.filter((s) => s.kind === 'aberta').sort((a, b) => a.position - b.position)

const COLORS = ['#9aa8bd', '#6ea8fe', '#b49cfd', '#ee8fee', '#ff9f5a', '#f0cb62', '#4fd3e6']
export function stageColor(stage, stages) {
  if (stage.color) return stage.color // escolhida por você na tela Etapas
  if (stage.kind === 'ganho') return '#3fdc98'
  if (stage.kind === 'perdido') return '#7d8597'
  return COLORS[Math.max(0, openStages(stages).findIndex((s) => s.id === stage.id)) % COLORS.length]
}

// texto legível sobre qualquer cor escolhida
export function textOn(hex) {
  const n = parseInt(hex.slice(1), 16)
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 140 ? '#0b0d10' : '#ffffff'
}

// acha um telefone dentro de um texto copiado ou selecionado
export function findPhone(text) {
  const match = cleanTitle(String(text || '')).match(/\+?\(?\d[\d \u00a0().\u2011\u2013-]{8,}\d/)
  if (!match) return null
  const raw = match[0]
  return validPhone(raw.startsWith('+') ? normalizePhone(raw) : normalizePhone(raw.replace(/\D/g, '').replace(/^0+/, '')))
}

export function formatPhone(phone) {
  const br = phone?.match(/^55(\d\d)(\d{4,5})(\d{4})$/)
  return br ? `+55 ${br[1]} ${br[2]}-${br[3]}` : phone ? '+' + phone : ''
}

export function greeting(now = new Date()) {
  const h = now.getHours()
  return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'
}

// preenche {saudacao}, {empresa}, {nome} e {cidade}; o que não tiver valor fica visível para você completar
export function fillMessage(body, lead = {}, now = new Date()) {
  const values = {
    empresa: lead.company && !titlePhone(lead.company) ? lead.company.trim() : '', // um número não é nome de empresa
    nome: (lead.contact || '').trim().split(/\s+/)[0],
    cidade: (lead.city || '').trim(),
  }
  const missing = new Set()
  const text = body.replace(/\{(sauda[cç][aã]o|empresa|nome|cidade)\}/gi, (match, field, offset) => {
    const key = field.toLowerCase()
    if (key.startsWith('sauda'))
      return /(^|[.!?\n])\s*$/.test(body.slice(0, offset)) ? greeting(now) : greeting(now).toLowerCase()
    if (values[key]) return values[key]
    missing.add(key)
    return match
  })
  return { text, missing: [...missing] }
}

// primeiro as mensagens da etapa, depois as de qualquer etapa, depois o resto
export function sortMessages(messages, stageId) {
  const rank = (m) => (m.stage_id === stageId ? 0 : m.stage_id == null ? 1 : 2)
  return [...messages].sort((a, b) => rank(a) - rank(b) || a.id - b.id)
}

// com texto, o WhatsApp abre a conversa com ele já na caixa, sem enviar
export const waLink = (phone, text) =>
  `https://web.whatsapp.com/send?phone=${phone}` + (text ? `&text=${encodeURIComponent(text)}` : '')

// o WhatsApp envolve números em marcas invisíveis de direção de texto
export const cleanTitle = (t) => (t || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim()

export const titlePhone = (title) => (/^\+[\d\s()\u2011-]{8,}$/.test(title) ? normalizePhone(title) : null)

// qual lead é esta conversa: pelo número, depois pelo vínculo salvo, depois pelo nome exato
export function matchLead(title, phone, { leads, chats }) {
  const number = normalizePhone(phone) || titlePhone(title)
  const byPhone = number && leads.find((l) => samePhone(l.phone, number))
  if (byPhone) return byPhone
  const linked = leads.find((l) => l.id === chats[title])
  if (linked) return linked
  if (number) return null
  const same = leads.filter((l) => l.company.trim().toLowerCase() === title.toLowerCase())
  return same.length === 1 ? same[0] : null
}
