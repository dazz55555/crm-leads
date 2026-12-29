-- Tags nos leads e o histórico de quanto tempo cada um ficou em cada etapa.
-- Rode uma vez no SQL Editor do Supabase. Só mexe em objetos com prefixo crm_.
begin;

alter table public.crm_leads add column if not exists tags text[] not null default '{}';

create table public.crm_stage_history (
  id bigint generated always as identity primary key,
  lead_id bigint not null references public.crm_leads(id) on delete cascade,
  stage_id bigint references public.crm_stages(id) on delete set null, -- vazio = não dá para saber qual era
  entered_at timestamptz not null default now()
);
create index crm_stage_history_lead on public.crm_stage_history (lead_id, entered_at);

-- o passado é reconstruído a partir das anotações "Movido para: ..." que o CRM já grava
with moves as (
  select a.lead_id, a.created_at as entered_at,
         (select s.id from public.crm_stages s where a.note = 'Movido para: ' || s.name order by s.position limit 1) as stage_id,
         row_number() over (partition by a.lead_id order by a.created_at desc, a.id desc) as recent
  from public.crm_activities a
  where a.note like 'Movido para: %'
)
insert into public.crm_stage_history (lead_id, stage_id, entered_at)
-- a chegada ao CRM: quem nunca mudou está na etapa atual desde então
select l.id,
       case when not exists (select 1 from moves m where m.lead_id = l.id) then l.stage_id end,
       l.created_at
from public.crm_leads l
union all
-- a última mudança é a etapa atual, mesmo que ela tenha sido renomeada depois
select m.lead_id, case when m.recent = 1 then l.stage_id else m.stage_id end, m.entered_at
from moves m join public.crm_leads l on l.id = m.lead_id;

-- daqui para frente o próprio banco anota, venha a mudança do painel ou da extensão
create function public.crm_track_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.crm_stage_history (lead_id, stage_id) values (new.id, new.stage_id);
  return new;
end $$;

create trigger crm_leads_track_new after insert on public.crm_leads
for each row execute function public.crm_track_stage();

create trigger crm_leads_track_move after update of stage_id on public.crm_leads
for each row when (old.stage_id is distinct from new.stage_id) execute function public.crm_track_stage();

-- quem é do CRM só lê: quem grava é o gatilho
alter table public.crm_stage_history enable row level security;
create policy crm_stage_history_member on public.crm_stage_history for select to authenticated
  using (public.crm_is_member());
revoke all on public.crm_stage_history from anon, authenticated;
grant select on public.crm_stage_history to authenticated;

commit;
