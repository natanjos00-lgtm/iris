-- Restrict push subscription CRUD policies to authenticated owners and
-- avoid re-evaluating auth.uid() for every row.
drop policy if exists "push_subs: dono apaga" on public.push_subs;
drop policy if exists "push_subs: dono atualiza" on public.push_subs;
drop policy if exists "push_subs: dono cria" on public.push_subs;
drop policy if exists "push_subs: dono le" on public.push_subs;

create policy "push_subs: dono apaga"
  on public.push_subs for delete to authenticated
  using ((select auth.uid()) = user_id);
create policy "push_subs: dono atualiza"
  on public.push_subs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "push_subs: dono cria"
  on public.push_subs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "push_subs: dono le"
  on public.push_subs for select to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists push_subs_user_id_idx on public.push_subs(user_id);
