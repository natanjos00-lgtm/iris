-- ÍRIS · Projetos (Agente de Projetos). Aplicado em 03/12/2026.
-- Os 6 projetos iniciais vieram do Notion (01/12/2026) e foram inseridos direto no banco, fora deste arquivo.
alter table public.items drop constraint if exists items_area_check;
alter table public.items add constraint items_area_check check (area in ('pessoal','trabalho','faculdade','casa','metas','projetos','biblioteca'));

create table if not exists public.projetos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  nome text not null,
  area text not null default '',
  objetivo text not null default '',
  status text not null default 'planejamento' check (status in ('ideia','planejamento','em_andamento','pausado','concluido')),
  prioridade text not null default 'media' check (prioridade in ('baixa','media','alta')),
  inicio date, prazo date,
  proxima_acao text not null default '',
  autonomia text not null default 'autonoma',
  pausado_ate date,
  origem text not null default 'você',
  ultima_atualizacao timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists projetos_user_idx on public.projetos(user_id, status);
alter table public.projetos enable row level security;
create policy "projetos: dona lê" on public.projetos for select using (user_id = (select auth.uid()));
create policy "projetos: dona cria" on public.projetos for insert with check (user_id = (select auth.uid()));
create policy "projetos: dona altera" on public.projetos for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "projetos: dona apaga" on public.projetos for delete using (user_id = (select auth.uid()));
