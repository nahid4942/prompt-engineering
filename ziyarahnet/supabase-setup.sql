-- Team workspace: Supabase setup
-- Run this whole file once in Supabase: SQL Editor > New query > Run.

-- 1. Tables ---------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  student_id  text unique not null,
  name        text not null,
  role        text not null check (role in ('cs','mk','ba')),
  perm        text not null default 'view' check (perm in ('view','none')),
  contact_email text,
  created_at  timestamptz not null default now()
);

-- Already ran an earlier version of this file? Run only this line:
-- alter table public.profiles add column if not exists contact_email text;

create table if not exists public.kv (
  key         text primary key,
  value       jsonb not null,
  updated_by  uuid references auth.users(id),
  updated_at  timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.kv enable row level security;

-- 2. Helper functions -----------------------------------------------------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.my_perm() returns text
language sql stable security definer set search_path = public as
$$ select perm from public.profiles where id = auth.uid() $$;

-- Which workspace data each role may write.
create or replace function public.can_write(k text) returns boolean
language sql stable security definer set search_path = public as
$$
  select case
    when public.my_role() is null then false
    when k in ('tasks','hist','feed','reqs','audit','notif','meet','files','logins') then true
    when k in ('roster','data','nb','models','charts','backups','sets','dict','rules','checks','tiles','runs','steps','recipes','auto','sec','runbook') then public.my_role() = 'cs'
    when k = 'mk' then public.my_role() = 'mk'
    when k = 'ba' then public.my_role() = 'ba'
    else false
  end
$$;

-- 3. Policies: profiles ---------------------------------------------------
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() = 'cs');

drop policy if exists "profiles insert" on public.profiles;
create policy "profiles insert" on public.profiles for insert to authenticated
  with check (public.my_role() = 'cs');

drop policy if exists "profiles update" on public.profiles;
create policy "profiles update" on public.profiles for update to authenticated
  using (public.my_role() = 'cs') with check (public.my_role() = 'cs');

drop policy if exists "profiles delete" on public.profiles;
create policy "profiles delete" on public.profiles for delete to authenticated
  using (public.my_role() = 'cs' and id <> auth.uid());

-- 4. Policies: workspace data ---------------------------------------------
-- Students with "No access" cannot read the published dataset; raw dataset files and backups are CS only.
drop policy if exists "kv read" on public.kv;
create policy "kv read" on public.kv for select to authenticated
  using (
    public.my_role() is not null
    and (key <> 'data' or public.my_role() = 'cs' or public.my_perm() = 'view')
    and (key not in ('backups','sets','logins') or public.my_role() = 'cs')
  );

drop policy if exists "kv insert" on public.kv;
create policy "kv insert" on public.kv for insert to authenticated
  with check (public.can_write(key));

drop policy if exists "kv update" on public.kv;
create policy "kv update" on public.kv for update to authenticated
  using (public.can_write(key)) with check (public.can_write(key));

-- 5. Live updates ---------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.kv;
exception when duplicate_object then null;
end $$;

-- 5b. File storage (team files tab) ---------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('team-files', 'team-files', false, 10485760)
on conflict (id) do nothing;

drop policy if exists "team files read" on storage.objects;
create policy "team files read" on storage.objects for select to authenticated
  using (bucket_id = 'team-files' and public.my_role() is not null);

drop policy if exists "team files upload" on storage.objects;
create policy "team files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'team-files' and public.my_role() is not null);

drop policy if exists "team files delete" on storage.objects;
create policy "team files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'team-files' and (owner = auth.uid() or public.my_role() = 'cs'));

-- 5c. Dataset storage (large files) ---------------------------------------
-- Rows live here as compressed files, not in the database tables.
--   raw/, clean/, sets/  : CS only
--   pub/                 : the masked copy analysts read (needs "View only" access)
insert into storage.buckets (id, name, public, file_size_limit)
values ('team-data', 'team-data', false, 157286400)
on conflict (id) do nothing;

drop policy if exists "team data read" on storage.objects;
create policy "team data read" on storage.objects for select to authenticated
  using (bucket_id = 'team-data' and (
    public.my_role() = 'cs'
    or (name like 'pub/%' and public.my_role() is not null and public.my_perm() = 'view')
  ));

drop policy if exists "team data upload" on storage.objects;
create policy "team data upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'team-data' and public.my_role() = 'cs');

drop policy if exists "team data update" on storage.objects;
create policy "team data update" on storage.objects for update to authenticated
  using (bucket_id = 'team-data' and public.my_role() = 'cs');

drop policy if exists "team data delete" on storage.objects;
create policy "team data delete" on storage.objects for delete to authenticated
  using (bucket_id = 'team-data' and public.my_role() = 'cs');

-- 6. First CS admin -------------------------------------------------------
-- a) Dashboard > Authentication > Users > Add user > Create new user
--      Email:    cs-01@workspace-team.com
--      Password: NG-2026|admin123      (login key, a "|", then password)
--      Tick "Auto Confirm User".
-- b) Then run this (change the name if you like):
--
-- insert into public.profiles (id, student_id, name, role, contact_email)
-- select id, 'CS-01', 'Nahid', 'cs', 'your-real-email@example.com' from auth.users
-- where email = 'cs-01@workspace-team.com';
--
-- Sign in with ID CS-01, key NG-2026, password admin123. Add everyone else
-- from the admin panel inside the app.