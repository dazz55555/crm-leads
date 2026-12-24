// O que a tela inicial mostra: a fila de quem precisa de você e poucos números de venda.
import { openStages, today } from './util.js'

export const FOLLOW_UP_DAYS = 2 // sem resposta por esse tempo entra na fila

const localDate = (iso) => new Date(iso).toLocaleDateString('en-CA')
const daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / 864e5)
const days = (n) => (n === 1 ? '1 dia' : `${n} dias`)
const total = (list) => list.reduce((sum, l) => sum + Number(l.value || 0), 0)

// etapa de quem não respondeu (reconhecida pelo nome): não é avanço no funil, esteja em que posição estiver
export const isSilent = (stage) => /sem\s+(resposta|retorno)|n[ãa]o\s+respond/i.test(stage.name)

// activities precisa vir da mais recente para a mais antiga
export function insights(leads, stages, activities, now = today()) {
  const silent = stages.filter(isSilent)
  const open = openStages(stages).filter((s) => !isSilent(s)) // só as etapas que avançam
  const [, sent, replied] = open
  const stageById = new Map(stages.map((s) => [s.id, s]))
  const history = new Map()
  for (const a of activities) {
    if (!history.has(a.lead_id)) history.set(a.lead_id, [])
    history.get(a.lead_id).push(a)
  }
  const movedTo = (lead, stage) => history.get(lead.id)?.find((a) => a.note === 'Movido para: ' + stage.name)
  // o lead chegou pelo menos até a etapa de posição "index"?
  const reached = (lead, index) => {
    const stage = stageById.get(lead.stage_id)
    // quem está ou passou por "sem resposta" foi abordado; resposta, só se passou por uma etapa que avança
    if (index === 1 && (silent.includes(stage) || silent.some((s) => movedTo(lead, s)))) return true
    return stage?.kind === 'ganho' || open.indexOf(stage) >= index || open.slice(index).some((s) => movedTo(lead, s))
  }

  const queue = []
  for (const lead of leads) {
    const stage = stageById.get(lead.stage_id)
    if (stage?.kind !== 'aberta') continue
    const index = isSilent(stage) ? 1 : open.indexOf(stage) // sem resposta se cobra com follow-up
    const idle = daysBetween(localDate(history.get(lead.id)?.[0]?.created_at || lead.created_at), now)
    let item
    if (lead.next_date) {
      if (lead.next_date > now) continue // já agendado: não é problema de hoje
      const late = daysBetween(lead.next_date, now)
      item = { rank: late ? 0 : 1, tone: late ? 'late' : 'now', reason: `${lead.next_action || 'Lembrete'} · ${late ? 'atrasado há ' + days(late) : 'hoje'}` }
    } else if (index >= 2) {
      item = { rank: 2, tone: 'hot', reason: index === 2 ? 'Respondeu: defina o próximo passo' : `${stage.name} sem próximo passo` }
    } else if (index === 1) {
      if (idle < FOLLOW_UP_DAYS) continue
      item = { rank: 3, tone: 'now', reason: `Sem resposta há ${days(idle)}: mande um follow-up` }
    } else {
      item = { rank: 4, tone: 'new', reason: 'Fazer o primeiro contato' }
    }
    queue.push({ ...item, lead, stage, index, idle })
  }
  // primeiro o que venceu; no empate, o mais perto de fechar, o de maior valor e o mais parado
  queue.sort((a, b) => a.rank - b.rank || b.index - a.index || (b.lead.value || 0) - (a.lead.value || 0) || b.idle - a.idle)

  const contacted = sent ? leads.filter((l) => reached(l, 1)) : []
  const answered = replied ? contacted.filter((l) => reached(l, 2)) : []
  const approachedToday = sent ? leads.filter((l) =>
    history.get(l.id)?.some((a) => a.note === 'Movido para: ' + sent.name && localDate(a.created_at) === now) ||
    (l.stage_id === sent.id && localDate(l.created_at) === now)).length : 0

  const closing = open.slice(open.length > 3 ? 3 : 2)
  const negotiating = leads.filter((l) => closing.some((s) => s.id === l.stage_id))
  const sold = leads.filter((l) => {
    const stage = stageById.get(l.stage_id)
    return stage?.kind === 'ganho' && localDate(movedTo(l, stage)?.created_at || l.created_at).slice(0, 7) === now.slice(0, 7)
  })

  return {
    queue,
    approachedToday,
    contacted: contacted.length,
    answered: answered.length,
    negotiating: { count: negotiating.length, value: total(negotiating) },
    sold: { count: sold.length, value: total(sold) },
    funnel: stages.filter((s) => s.kind !== 'perdido').map((stage) => ({ stage, count: leads.filter((l) => l.stage_id === stage.id).length })),
    lost: leads.filter((l) => stageById.get(l.stage_id)?.kind === 'perdido').length,
  }
}
