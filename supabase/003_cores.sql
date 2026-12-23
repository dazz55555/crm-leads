-- Cor escolhida para cada etapa. Rode uma vez no SQL Editor do Supabase.
alter table public.crm_stages
  add column if not exists color text check (color ~ '^#[0-9a-fA-F]{6}$');
