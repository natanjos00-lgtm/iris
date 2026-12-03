-- ÍRIS · Ideias vindas do Trello (só leitura do Trello).
-- conector_segredos: guarda a chave e o token do Trello. RLS ligado e SEM políticas: só as funções do servidor
-- (chave de serviço) leem. O app nunca vê o token depois de salvo.
create table if not exists public.conector_segredos (
  user_id uuid not null references auth.users(id) on delete cascade,
  servico text not null,
  dados jsonb not null default '{}'::jsonb,
  config jsonb not null default '{}'::jsonb,
  ultima_sync timestamptz,
  ultimo_erro text,
  updated_at timestamptz not null default now(),
  primary key (user_id, servico)
);
alter table public.conector_segredos enable row level security;
revoke all on public.conector_segredos from anon, authenticated;

-- ideias: cartões trazidos do Trello (e, no futuro, de outras fontes) para virar post.
create table if not exists public.ideias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  origem text not null default 'trello',
  external_id text not null,
  titulo text not null default '',
  descricao text not null default '',
  url text,
  quadro text not null default '',
  lista text not null default '',
  etiquetas text[] not null default '{}',
  status text not null default 'nova' check (status in ('nova','usada','arquivada')),
  atualizada_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, origem, external_id)
);
create index if not exists ideias_user_idx on public.ideias(user_id, status, atualizada_em desc);
alter table public.ideias enable row level security;
create policy "ideias: dona lê" on public.ideias for select using (user_id = (select auth.uid()));
create policy "ideias: dona altera" on public.ideias for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "ideias: dona apaga" on public.ideias for delete using (user_id = (select auth.uid()));
