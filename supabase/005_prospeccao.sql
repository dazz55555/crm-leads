-- Links dos leads prospectados. Rode uma vez no SQL Editor do Supabase.
alter table public.crm_leads
  add column if not exists instagram text,
  add column if not exists maps_url text;
