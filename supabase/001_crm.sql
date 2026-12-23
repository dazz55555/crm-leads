-- CRM de leads. Rode no SQL Editor do Supabase.
-- Só cria objetos com prefixo crm_; não altera nada do outro sistema.
begin;

create table public.crm_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create function public.crm_is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crm_members m where m.user_id = auth.uid())
$$;

create table public.crm_stages (
  id bigint generated always as identity primary key,
  name text not null check (btrim(name) <> ''),
  position int not null,
  kind text not null default 'aberta' check (kind in ('aberta','ganho','perdido'))
);

create table public.crm_leads (
  id bigint generated always as identity primary key,
  company text not null check (btrim(company) <> ''),
  contact text,
  phone text unique check (phone ~ '^[0-9]{10,15}$'),
  niche text,
  city text,
  site text,
  problem text,
  value numeric(12,2) check (value >= 0),
  stage_id bigint not null references public.crm_stages(id),
  next_action text,
  next_date date,
  created_at timestamptz not null default now()
);

create table public.crm_activities (
  id bigint generated always as identity primary key,
  lead_id bigint not null references public.crm_leads(id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

-- histórico automático de mudança de etapa
create function public.crm_log_stage() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.stage_id is distinct from old.stage_id then
    insert into public.crm_activities (lead_id, note)
    select new.id, 'Movido para: ' || s.name from public.crm_stages s where s.id = new.stage_id;
  end if;
  return new;
end $$;

create trigger crm_leads_stage after update on public.crm_leads
for each row execute function public.crm_log_stage();

alter table public.crm_members enable row level security;  -- sem políticas: ninguém lê pela API
alter table public.crm_stages enable row level security;
alter table public.crm_leads enable row level security;
alter table public.crm_activities enable row level security;

create policy crm_stages_member on public.crm_stages for all to authenticated
  using (public.crm_is_member()) with check (public.crm_is_member());
create policy crm_leads_member on public.crm_leads for all to authenticated
  using (public.crm_is_member()) with check (public.crm_is_member());
create policy crm_activities_member on public.crm_activities for all to authenticated
  using (public.crm_is_member()) with check (public.crm_is_member());

revoke all on public.crm_members, public.crm_stages, public.crm_leads, public.crm_activities from anon, authenticated;
grant select, insert, update, delete on public.crm_stages, public.crm_leads, public.crm_activities to authenticated;

insert into public.crm_stages (name, position, kind) values
  ('A abordar',1,'aberta'), ('Mensagem enviada',2,'aberta'), ('Respondeu',3,'aberta'),
  ('Proposta/demo',4,'aberta'), ('Negociando',5,'aberta'), ('Fechado',6,'ganho'), ('Perdido',7,'perdido');

commit;
