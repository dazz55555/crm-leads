// Ações da extensão sobre o banco. Recebe o banco e o armazenamento de fora para dar para simular.
import { inDays, normalizePhone, validPhone, samePhone, openStages, stageColor, formatPhone, waLink } from '../src/util.js'

// chaves locais: chats   = nome da conversa -> id do lead
//                past    = leads que já saíram da entrada (a automação não os puxa de volta)
//                pending = conversa que o painel mandou abrir: { id, text, at }
export function createCore({ db, run, store, tabs, windows }) {
  const bump = () => store.set({ rev: Date.now() })
  const getStages = () => run(db.from('crm_stages').select('*').order('position'))
  const getLeads = () => run(db.from('crm_leads').select('*').order('next_date', { nullsFirst: false }).order('id'))
  const getMessages = () => run(db.from('crm_messages').select('*').order('id')).catch(() => null) // null = falta o script 004
  const update = (id, values) => run(db.from('crm_leads').update(values).eq('id', id).select().single())
  async function remember(key, name, value) {
    const map = (await store.get(key)) || {}
    if (value === undefined) delete map[name]
    else map[name] = value
    await store.set({ [key]: map })
  }

  return {
    async state() {
      const { data } = await db.auth.getSession()
      if (!data.session) return { loggedIn: false, stages: [], leads: [], chats: {}, messages: null }
      const [stages, leads, messages] = await Promise.all([getStages(), getLeads(), getMessages()])
      const [first] = openStages(stages)
      const past = (await store.get('past')) || {}
      const moved = leads.filter((l) => l.stage_id !== first?.id && !past[l.id])
      if (moved.length) {
        moved.forEach((l) => { past[l.id] = true })
        await store.set({ past })
      }
      return {
        loggedIn: true,
        stages: stages.map((s) => ({ ...s, color: stageColor(s, stages) })),
        leads,
        messages,
        chats: (await store.get('chats')) || {},
        pending: (await store.get('pending')) || null,
      }
    },

    // número vindo do painel: cria o lead se for novo e anota o que vai para a caixa de texto
    async prospect({ phone, company, text }) {
      const number = validPhone(String(phone || '').replace(/\D/g, ''))
      if (!number) throw new Error('Número inválido.')
      const [stages, leads] = await Promise.all([getStages(), getLeads()])
      let lead = leads.find((l) => samePhone(l.phone, number))
      const isNew = !lead
      if (isNew) {
        const stage = openStages(stages)[0] || stages[0]
        lead = await run(db.from('crm_leads').insert({ company: company?.trim() || formatPhone(number), phone: number, stage_id: stage.id }).select().single())
      }
      await store.set({ pending: { id: lead.id, text: text || '', at: Date.now() } })
      await bump()
      return { lead, isNew }
    },

    // abre a conversa na aba do WhatsApp que já está aberta; só recarrega se a extensão não estiver nela
    async goto({ phone, text }) {
      const number = validPhone(String(phone || '').replace(/\D/g, ''))
      if (!number) throw new Error('Número inválido.')
      const url = waLink(number, text)
      const open = await tabs.query({ url: 'https://web.whatsapp.com/*' })
      const tab = open.find((t) => t.active) || open[0]
      if (!tab) { await tabs.create({ url }); return }
      await tabs.update(tab.id, { active: true })
      await windows.update(tab.windowId, { focused: true })
      try { await tabs.sendMessage(tab.id, { type: 'crm:openChat', phone: number, text: text || '' }) }
      catch { await tabs.update(tab.id, { url }) }
    },

    // a conversa que o painel abriu apareceu: guarda o nome dela no lead
    async arrived({ title }) {
      const pending = await store.get('pending')
      if (!pending) return
      await remember('chats', title, pending.id)
      await store.set({ pending: null })
      await bump()
    },

    // contacts: [{ title, phone, sent }]; sem stage_id vale o padrão: enviada se você já escreveu, senão entrada
    async add({ contacts, stage_id }) {
      const [stages, leads] = await Promise.all([getStages(), getLeads()])
      const [first, second] = openStages(stages)
      const chats = (await store.get('chats')) || {}
      const past = (await store.get('past')) || {}
      const added = []
      let existing = 0
      try {
        for (const { title, phone, sent } of contacts) {
          const number = validPhone(normalizePhone(phone))
          let lead = number && leads.find((l) => samePhone(l.phone, number))
          if (lead) existing++
          else {
            const stage = stages.find((s) => s.id === stage_id) || (sent && second) || first || stages[0]
            lead = await run(db.from('crm_leads').insert({ company: title, phone: number, stage_id: stage.id }).select().single())
            leads.push(lead)
            added.push(lead)
            // etapa escolhida por você, ou já enviada: a automação não mexe
            if (stage_id || sent) past[lead.id] = true
          }
          chats[title] = lead.id
        }
      } finally {
        // se um falhar no meio, os que entraram continuam vinculados
        await store.set({ chats, past })
        await bump()
      }
      return { added, existing }
    },

    async moveMany({ ids, stage_id }) {
      await run(db.from('crm_leads').update({ stage_id }).in('id', ids).select())
      const past = (await store.get('past')) || {}
      ids.forEach((id) => { past[id] = true })
      await store.set({ past })
      await bump()
    },

    // vincula a conversa a um lead; sem id, desfaz o vínculo
    async link({ title, id }) {
      await remember('chats', title, id ?? undefined)
      await bump()
    },

    async move({ id, stage_id }) {
      await update(id, { stage_id })
      await remember('past', id, true)
      await bump()
    },

    async schedule({ id, days, action }) {
      const values = { next_date: inDays(days) }
      if (action) values.next_action = action
      await update(id, values)
      await bump()
    },

    // você já mandou mensagem: sai da entrada, uma única vez
    async sent({ id }) {
      if (((await store.get('past')) || {})[id]) return null
      const [stages, leads] = await Promise.all([getStages(), getLeads()])
      const [first, second] = openStages(stages)
      if (!second || leads.find((l) => l.id === id)?.stage_id !== first.id) return null
      await update(id, { stage_id: second.id })
      await remember('past', id, true)
      await bump()
      return second.name
    },
  }
}
