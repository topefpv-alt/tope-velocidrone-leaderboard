-- VelociDrone racing site: database schema for Supabase.
-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: it only creates what is missing and replaces policies/functions.

-- ---------------------------------------------------------------- tables

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 40),
  tag text check (char_length(tag) <= 6),
  color text not null default '#7c5cff',
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Pilot' check (char_length(display_name) between 1 and 40),
  avatar_url text,
  discord_name text,
  velocidrone_name text check (char_length(velocidrone_name) <= 60),
  country text check (country ~ '^[A-Z]{2}$'),
  team_id uuid references public.teams (id) on delete set null,
  role text not null default 'pilot' check (role in ('pilot', 'admin')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists status text not null default 'pending' check (status in ('pending', 'approved', 'blocked'));
-- Avatars may only point at Discord's CDN (no tracking pixels or odd URLs).
do $$ begin
  alter table public.profiles add constraint profiles_avatar_discord check (avatar_url is null or avatar_url ~ '^https://cdn\.discordapp\.com/');
exception when duplicate_object then null; end $$;

-- VelociDrone leaderboard data, written by the GitHub Actions job with the service key.
-- Keys: meta, history, pilots, notify-queue, track:<id>
create table if not exists public.site_data (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  format text not null check (format in ('bump_up', 'single_elim', 'points', 'time_trial')),
  status text not null default 'draft' check (status in ('draft', 'open', 'live', 'finished')),
  starts_at timestamptz not null,
  track_id integer,
  track_name text,
  team_event boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  results jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Pilots entered in an event: registered users, or guests typed in by an admin.
create table if not exists public.event_pilots (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  team_id uuid references public.teams (id) on delete set null,
  seed_time numeric(8, 3),
  created_at timestamptz not null default now(),
  unique (event_id, profile_id)
);
create index if not exists event_pilots_event on public.event_pilots (event_id);

-- ---------------------------------------------------------------- helpers

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'approved');
$$;

create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
$$;

-- New login -> profile.
-- Only Discord logins count: accounts made any other way (for example the
-- email sign-up Supabase has on by default) start blocked and can never be admin.
-- The very first Discord account becomes admin; everyone after waits for approval.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  is_discord boolean := coalesce(new.raw_app_meta_data->>'provider', '') = 'discord';
  name text := coalesce(meta->'custom_claims'->>'global_name', meta->>'full_name', meta->>'name', meta->>'user_name', 'Pilot');
  avatar text := meta->>'avatar_url';
  first_admin boolean;
begin
  perform pg_advisory_xact_lock(424242); -- two simultaneous first logins can't both become admin
  first_admin := is_discord and not exists (select 1 from public.profiles where role = 'admin');
  if avatar is not null and avatar !~ '^https://cdn\.discordapp\.com/' then avatar := null; end if;
  insert into public.profiles (id, display_name, avatar_url, discord_name, role, status)
  values (
    new.id,
    left(coalesce(nullif(trim(name), ''), 'Pilot'), 40),
    avatar,
    left(coalesce(meta->>'name', meta->>'user_name'), 60),
    case when first_admin then 'admin' else 'pilot' end,
    case when first_admin then 'approved' when is_discord then 'pending' else 'blocked' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only admins can change anyone's role or approval.
create or replace function public.guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.status is distinct from old.status) and not public.is_admin() then
    raise exception 'Only admins can change roles or approvals';
  end if;
  -- Discord identity fields come from Discord, not from the user.
  if (new.id is distinct from old.id or new.discord_name is distinct from old.discord_name
      or new.avatar_url is distinct from old.avatar_url or new.created_at is distinct from old.created_at)
     and not public.is_admin() then
    raise exception 'Those profile fields cannot be changed';
  end if;
  if new.id = auth.uid() and (new.role <> 'admin' or new.status <> 'approved') and old.role = 'admin' then
    raise exception 'You cannot remove your own admin access';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role before update on public.profiles
  for each row execute function public.guard_role();

-- Pilots signing themselves up always appear under their own profile name and team.
create or replace function public.guard_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    select left(display_name, 40), team_id into new.name, new.team_id from public.profiles where id = auth.uid();
    new.seed_time := null;
  end if;
  return new;
end;
$$;
drop trigger if exists event_pilots_guard on public.event_pilots;
create trigger event_pilots_guard before insert on public.event_pilots
  for each row execute function public.guard_entry();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists events_touch on public.events;
create trigger events_touch before update on public.events
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- row level security
-- VelociDrone leaderboards (site_data) are public. Racing features need an
-- approved login: nothing below is readable until an admin approves the account. Approved members
-- can read everything (draft events: admins only). Admins write everything.
-- Pilots edit their own profile and sign up for / leave events that are open.
-- A pending user can only read their own profile, to see that they are waiting.

alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.event_pilots enable row level security;
alter table public.site_data enable row level security;

drop policy if exists "read teams" on public.teams;
create policy "read teams" on public.teams for select using (public.is_approved());
drop policy if exists "admins write teams" on public.teams;
create policy "admins write teams" on public.teams for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "read profiles" on public.profiles;
create policy "read profiles" on public.profiles for select using (id = auth.uid() or public.is_approved());
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
drop policy if exists "admins delete profiles" on public.profiles; -- block instead of delete

drop policy if exists "read events" on public.events;
create policy "read events" on public.events for select using ((status <> 'draft' and public.is_approved()) or public.is_admin());
drop policy if exists "admins write events" on public.events;
create policy "admins write events" on public.events for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "read entries" on public.event_pilots;
create policy "read entries" on public.event_pilots for select using (public.is_approved());
drop policy if exists "admins write entries" on public.event_pilots;
create policy "admins write entries" on public.event_pilots for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "sign up for open events" on public.event_pilots;
create policy "sign up for open events" on public.event_pilots for insert with check (
  profile_id = auth.uid() and seed_time is null and public.is_approved()
  and exists (select 1 from public.events e where e.id = event_id and e.status = 'open')
);
drop policy if exists "leave open events" on public.event_pilots;
create policy "leave open events" on public.event_pilots for delete using (
  profile_id = auth.uid()
  and exists (select 1 from public.events e where e.id = event_id and e.status = 'open')
);

drop policy if exists "read site data" on public.site_data;
create policy "read site data" on public.site_data for select using (key <> 'notify-queue'); -- leaderboards are public
-- No write policy: only the service key (GitHub Actions) writes site_data.

-- Trigger functions are never called directly.
revoke execute on function public.handle_new_user(), public.guard_role(), public.guard_entry(), public.touch_updated_at() from public;
