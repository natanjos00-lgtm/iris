-- ÍRIS · Memória (Central de Conhecimento): registros tipados com origem, data, importância, privacidade e confiabilidade.
-- Aplicada em 03/12/2026 como "iris_memoria". Cada update/delete guarda a versão anterior em memorias_versoes.
create table if not exists public.memorias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  tipo text not null default 'fato' check (tipo in ('fato','preferencia','projeto','decisao','referencia','aprendizado','evento','pessoa')),
  titulo text not null, conteudo text not null default '', area text not null default '', fonte text not null default 'conversa',
  importancia text not null default 'media' check (importancia in ('baixa','media','alta','essencial')),
  privacidade text not null default 'normal' check (privacidade in ('normal','sensivel')),
  confiabilidade text not null default 'confirmada' check (confiabilidade in ('confirmada','relato','hipotese')),
  estado text not null default 'ativa' check (estado in ('ativa','arquivada')),
  relacionadas uuid[] not null default '{}', revisado_em timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists memorias_user_idx on public.memorias(user_id, estado, importancia);
alter table public.memorias enable row level security;
create policy "memorias: dona lê" on public.memorias for select using (user_id = (select auth.uid()));
create policy "memorias: dona cria" on public.memorias for insert with check (user_id = (select auth.uid()));
create policy "memorias: dona altera" on public.memorias for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "memorias: dona apaga" on public.memorias for delete using (user_id = (select auth.uid()));
create table if not exists public.memorias_versoes (
  id bigint generated always as identity primary key, memoria_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade, operacao text not null, antes jsonb not null, em timestamptz not null default now()
);
alter table public.memorias_versoes enable row level security;
create policy "memorias_versoes: dona lê" on public.memorias_versoes for select using (user_id = (select auth.uid()));
create or replace function public.memorias_guardar_versao() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.memorias_versoes(memoria_id, user_id, operacao, antes) values (old.id, old.user_id, lower(tg_op), to_jsonb(old));
  if tg_op = 'UPDATE' then new.updated_at = now(); return new; end if;
  return old;
end $$;
drop trigger if exists memorias_versao on public.memorias;
create trigger memorias_versao before update or delete on public.memorias for each row execute function public.memorias_guardar_versao();
revoke execute on function public.memorias_guardar_versao() from anon, authenticated;
