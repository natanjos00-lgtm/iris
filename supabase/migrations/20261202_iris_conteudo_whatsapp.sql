-- ÍRIS · Agente de Conteúdo e entrada pelo WhatsApp (compartilhar com a ÍRIS).
-- 1) posts: rascunhos e histórico de posts (texto por rede; imagens ficam no aparelho, não no banco).
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  tema text not null default '',
  redes text[] not null default '{}',
  textos jsonb not null default '{}'::jsonb,
  imagem jsonb not null default '{}'::jsonb,
  status text not null default 'rascunho' check (status in ('rascunho','aprovado','publicado','arquivado')),
  publicado jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_user_idx on public.posts(user_id, created_at desc);
alter table public.posts enable row level security;
create policy "posts: dona lê" on public.posts for select using (user_id = (select auth.uid()));
create policy "posts: dona cria" on public.posts for insert with check (user_id = (select auth.uid()));
create policy "posts: dona altera" on public.posts for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "posts: dona apaga" on public.posts for delete using (user_id = (select auth.uid()));

-- 2) inbox_events: aceita o que a usuária compartilha do WhatsApp; ela mesma pode inserir só essa origem.
alter table public.inbox_events drop constraint if exists inbox_events_source_check;
alter table public.inbox_events add constraint inbox_events_source_check check (source = any (array['gmail','agenda','drive','whatsapp']));
create policy "inbox_events: dona traz do whatsapp" on public.inbox_events for insert
  with check (user_id = (select auth.uid()) and source = 'whatsapp');
