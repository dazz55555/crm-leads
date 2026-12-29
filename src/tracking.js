// Tags do lead e o tempo que ele ficou em cada etapa.

// aceita lista ou texto separado por vírgula; sem vazias nem repetidas (ignorando maiúsculas)
export function cleanTags(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/[,;]/)
  const seen = new Map()
  for (const raw of list) {
    const tag = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag)
  }
  return [...seen.values()]
}

export const allTags = (leads) => cleanTags(leads.flatMap((l) => l.tags || [])).sort((a, b) => a.localeCompare(b))

export function byLead(rows) {
  const map = new Map()
  for (const row of rows || []) {
    if (!map.has(row.lead_id)) map.set(row.lead_id, [])
    map.get(row.lead_id).push(row)
  }
  return map
}

// soma as idas e voltas de cada etapa; a atual conta até agora
export function stageTimes(lead, rows = [], now = Date.now()) {
  const path = [...rows].sort((a, b) => new Date(a.entered_at) - new Date(b.entered_at))
  const total = new Map()
  path.forEach((row, i) => {
    const end = i + 1 < path.length ? new Date(path[i + 1].entered_at) : now
    total.set(row.stage_id, (total.get(row.stage_id) || 0) + Math.max(0, end - new Date(row.entered_at)))
  })
  // desde quando está na atual sem sair; sem registro dela no fim, acabou de mudar na tela
  let since = path.length
  while (since && path[since - 1].stage_id === lead.stage_id) since--
  const current = since < path.length ? Math.max(0, now - new Date(path[since].entered_at)) : 0
  if (!total.has(lead.stage_id)) total.set(lead.stage_id, 0)
  return { current, total }
}

export function duration(ms) {
  const hours = Math.floor(ms / 36e5)
  if (hours < 1) return 'menos de 1 h'
  if (hours < 24) return hours + ' h'
  const days = Math.floor(hours / 24)
  return days === 1 ? '1 dia' : days + ' dias'
}
