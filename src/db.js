import { createClient } from '@supabase/supabase-js'

export * from './util.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_KEY

// na extensão, o painel lateral e o serviço em segundo plano dividem o login pelo chrome.storage
const area = globalThis.chrome?.storage?.local
const options = area && {
  auth: {
    detectSessionInUrl: false,
    storage: {
      getItem: async (k) => (await area.get(k))[k] ?? null,
      setItem: (k, v) => area.set({ [k]: v }),
      removeItem: (k) => area.remove(k),
    },
  },
}

export const db = url && key ? createClient(url, key, options || undefined) : null

// lança erro em vez de deixar falhas passarem em silêncio
export async function run(query) {
  const { data, error } = await query
  if (error) throw new Error(error.code === '23505' ? 'Já existe um lead com esse telefone.' : error.message)
  return data
}
