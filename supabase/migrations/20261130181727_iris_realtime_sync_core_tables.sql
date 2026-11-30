-- Enable authenticated clients to receive changes for their own core records.
-- Row-level security remains the authorization boundary.
alter publication supabase_realtime add table public.items, public.fintx, public.fin;
