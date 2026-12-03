-- ÍRIS · post da semana (agente proativo) e publicação no LinkedIn.
alter table public.posts add column if not exists origem text not null default 'manual';
alter table public.posts add column if not exists proposal_id uuid references public.proposals(id) on delete set null;
alter table public.posts add column if not exists ideia_id uuid references public.ideias(id) on delete set null;
