// Lê a lista em JSON, arruma cada campo e separa o que é novo, repetido ou com problema.
import { normalizePhone, validPhone, samePhone } from './util.js'
import { cleanTags } from './tracking.js'

export const MODEL = {
  origem: 'Prospecção · Campinas/SP · padarias',
  leads: [
    {
      empresa: 'Padaria Exemplo',
      telefone: '(19) 90000-0000',
      contato: '',
      nicho: 'Padaria',
      cidade: 'Campinas',
      site: '',
      instagram: '@padariaexemplo',
      maps: 'https://maps.google.com/?q=Padaria+Exemplo',
      problema: 'Não tem site; o cardápio só existe em fotos no Instagram',
      valor: null,
      tags: ['prioridade'],
      observacao: '4,8 estrelas em 120 avaliações no Google',
    },
  ],
}

const text = (v) => (v == null ? '' : String(v).trim()) || null

// só aceita endereços http(s): um "javascript:" numa lista não pode virar link
export function webUrl(v) {
  const s = text(v)
  if (!s || /\s/.test(s)) return null
  const url = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s
  return /^https?:\/\/[^/]+\.[^/]+/i.test(url) ? url : null
}

export function instagramUrl(v) {
  const s = text(v)
  if (!s) return null
  const handle = s.match(/^@?([\w.]{1,30})$/)?.[1]
  if (handle && !/\.com(\.br)?$/i.test(handle)) return 'https://instagram.com/' + handle
  const url = webUrl(s)
  return url && /^https?:\/\/(www\.)?instagram\.com\//i.test(url) ? url : null
}

const plain = (s) => (s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
const profile = (url) => (url || '').match(/instagram\.com\/([\w.]+)/i)?.[1].toLowerCase()

export function sameLead(a, b) {
  if (samePhone(a.phone, b.phone)) return true
  if (profile(a.instagram) && profile(a.instagram) === profile(b.instagram)) return true
  return plain(a.company) === plain(b.company) && plain(a.city) === plain(b.city)
}

function toLead(item) {
  const raw = text(item.telefone)
  // "019 9..." é comum: o zero na frente do DDD não faz parte do número
  const phone = raw ? normalizePhone(raw.replace(/^[\s(]*0+/, '')) : null
  const value = item.valor === '' || item.valor == null ? null : Number(item.valor)
  const errors = []
  if (!text(item.empresa)) errors.push('sem nome da empresa')
  if (raw && !validPhone(phone)) errors.push(`telefone incompleto (${raw})`)
  if (value != null && !(value >= 0)) errors.push('valor precisa ser um número, sem R$')
  return {
    errors,
    note: text(item.observacao),
    lead: {
      company: text(item.empresa),
      contact: text(item.contato),
      phone,
      niche: text(item.nicho),
      city: text(item.cidade),
      site: text(item.site),
      problem: text(item.problema),
      value,
      instagram: instagramUrl(item.instagram),
      maps_url: webUrl(item.maps),
      tags: cleanTags(item.tags),
    },
  }
}

// aceita {origem, leads: [...]} ou direto a lista, mesmo colada com ``` em volta
export function parseList(source, existing) {
  const clean = source.trim().replace(/^```\w*\s*|\s*```$/g, '')
  if (!clean) return null
  let data
  try { data = JSON.parse(clean) } catch { return { error: 'O texto não é um JSON válido. Confira vírgulas e aspas.' } }
  const list = Array.isArray(data) ? data : data?.leads
  if (!Array.isArray(list) || !list.length) return { error: 'Não achei a lista "leads".' }

  const fresh = [], repeated = [], invalid = []
  list.forEach((item, i) => {
    const { errors, note, lead } = toLead(item || {})
    const name = lead.company || `Item ${i + 1}`
    if (errors.length) return invalid.push({ name, reason: errors.join('; ') })
    const found = existing.find((l) => sameLead(l, lead))
    if (found) return repeated.push({ name, reason: `já está no CRM como ${found.company}` })
    if (fresh.some((f) => sameLead(f.lead, lead))) return repeated.push({ name, reason: 'aparece duas vezes na lista' })
    fresh.push({ lead, note })
  })
  return { origin: text(data.origem), fresh, repeated, invalid }
}
