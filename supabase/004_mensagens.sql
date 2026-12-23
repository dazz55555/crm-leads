-- Mensagens prontas. Rode uma vez no SQL Editor do Supabase.
begin;

create table public.crm_messages (
  id bigint generated always as identity primary key,
  name text not null check (btrim(name) <> ''),
  body text not null check (btrim(body) <> ''),
  stage_id bigint references public.crm_stages(id) on delete set null, -- vazio = qualquer etapa
  created_at timestamptz not null default now()
);

alter table public.crm_messages enable row level security;
create policy crm_messages_member on public.crm_messages for all to authenticated
  using (public.crm_is_member()) with check (public.crm_is_member());

revoke all on public.crm_messages from anon, authenticated;
grant select, insert, update, delete on public.crm_messages to authenticated;

commit;
