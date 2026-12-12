-- VelociDrone Racing League: database schema for Supabase.
-- Run it in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run after updates: it only adds what is missing and replaces
-- functions and policies.
--
-- Who can do what (enforced here, not just in the website):
--   anyone      read leaderboards, races, results, ratings, teams, approved pilots
--   approved    edit own profile; sign up for / leave open races; accept team invites
--   pilot roles a user can hold several at once:
--     race_manager  create and run races (pilots, seeds, heat results)
--     team_manager  invite pilots to their own team, remove them, sign them up
--     admin         everything, including approvals, roles and teams

-- ---------------------------------------------------------------- tables

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 40),
  tag text check (char_length(tag) <= 6),
  color text not null default '#7c5cff' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Pilot' check (char_length(display_name) between 1 and 40),
  avatar_url text check (avatar_url is null or avatar_url ~ '^https://cdn\.discordapp\.com/'),
  velocidrone_name text check (char_length(velocidrone_name) <= 60),
  country text check (country ~ '^[A-Z]{2}$'),
  team_id uuid references public.teams (id) on delete set null,
  roles text[] not null default '{pilot}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  created_at timestamptz not null default now()
);
-- Upgrades from earlier versions of this file (single "role" column, discord_name on profiles).
alter table public.profiles add column if not exists roles text[] not null default '{pilot}';
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'role') then
    execute $m$update public.profiles set roles = case role when 'admin' then '{pilot,admin}'::text[] when 'manager' then '{pilot,team_manager}'::text[] else '{pilot}'::text[] end$m$;
    alter table public.profiles drop column role;
  end if;
  alter table public.profiles drop constraint if exists profiles_roles_check;
  alter table public.profiles add constraint profiles_roles_check check (roles <@ array['pilot', 'race_manager', 'team_manager', 'admin']::text[]);
end $$;

-- Private details: only the member and admins can read them.
create table if not exists public.member_private (
  id uuid primary key references public.profiles (id) on delete cascade,
  discord_name text,
  created_at timestamptz not null default now()
);
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'discord_name') then
    execute 'insert into public.member_private (id, discord_name) select id, discord_name from public.profiles on conflict (id) do nothing';
    alter table public.profiles drop column discord_name;
  end if;
end $$;

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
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
-- Automatic qualifying: progress written by the update job (service key); a race manager clears it to reopen.
alter table public.events add column if not exists qualifying_status jsonb;

-- One member per VelociDrone name, so nobody can claim another pilot's lap times.
create unique index if not exists profiles_velocidrone_name_unique on public.profiles (lower(velocidrone_name)) where velocidrone_name is not null;

-- Pilots entered in a race: members, or guests typed in by a race manager.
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

-- Team invites: a team manager (or admin) invites a pilot; the pilot accepts or declines.
create table if not exists public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create unique index if not exists team_invites_one_pending on public.team_invites (team_id, profile_id) where status = 'pending';

-- VelociDrone leaderboard data, written by the GitHub Actions job with the service key.
-- Keys: meta, history, pilots, notify-queue, track:<id>
create table if not exists public.site_data (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers

create or replace function public.has_role(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved' and r = any (roles));
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$ select public.has_role('admin'); $$;
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
$$;
create or replace function public.can_run_races() returns boolean
language sql stable security definer set search_path = public as $$ select public.has_role('admin') or public.has_role('race_manager'); $$;
create or replace function public.is_manager_of(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select t is not null and exists (select 1 from public.profiles where id = auth.uid() and status = 'approved' and 'team_manager' = any (roles) and team_id = t);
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
  first_admin := is_discord and not exists (select 1 from public.profiles where 'admin' = any (roles));
  if avatar is not null and avatar !~ '^https://cdn\.discordapp\.com/' then avatar := null; end if;
  insert into public.profiles (id, display_name, avatar_url, roles, status)
  values (
    new.id,
    left(coalesce(nullif(trim(name), ''), 'Pilot'), 40),
    avatar,
    case when first_admin then '{pilot,admin}'::text[] else '{pilot}'::text[] end,
    case when first_admin then 'approved' when is_discord then 'pending' else 'blocked' end
  )
  on conflict (id) do nothing;
  insert into public.member_private (id, discord_name)
  values (new.id, left(coalesce(meta->>'name', meta->>'user_name'), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profile changes: roles and approval only by admins; team only via invites,
-- team managers' functions or admins; identity fields never by the member.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.roles is distinct from old.roles or new.status is distinct from old.status) and not public.is_admin() then
    raise exception 'Only admins can change roles or approvals';
  end if;
  if new.team_id is distinct from old.team_id and not public.is_admin()
     and coalesce(current_setting('app.team_change', true), '') <> 'on'
     and not (new.team_id is null and new.id = auth.uid()) then
    raise exception 'Join a team by accepting an invite from its manager';
  end if;
  if (new.id is distinct from old.id or new.avatar_url is distinct from old.avatar_url or new.created_at is distinct from old.created_at)
     and not public.is_admin() then
    raise exception 'Those profile fields cannot be changed';
  end if;
  if new.id = auth.uid() and 'admin' = any (old.roles) and (not ('admin' = any (new.roles)) or new.status <> 'approved') then
    raise exception 'You cannot remove your own admin access';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_role on public.profiles;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile();
drop function if exists public.guard_role();

-- Accept or decline an invite (only the invited pilot). Accepting moves the
-- pilot into the team (one team per pilot) and cancels their other invites.
create or replace function public.respond_team_invite(invite uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare inv public.team_invites;
begin
  select * into inv from public.team_invites where id = invite for update;
  if inv.id is null or inv.profile_id <> auth.uid() or inv.status <> 'pending' then raise exception 'Invite not found'; end if;
  if not public.is_approved() then raise exception 'Your account is not approved yet'; end if;
  if accept and public.has_role('team_manager') then raise exception 'Team managers change teams through an admin'; end if;
  update public.team_invites set status = case when accept then 'accepted' else 'declined' end, responded_at = now() where id = invite;
  if accept then
    perform set_config('app.team_change', 'on', true);
    update public.profiles set team_id = inv.team_id where id = auth.uid();
    perform set_config('app.team_change', 'off', true);
    update public.team_invites set status = 'cancelled', responded_at = now() where profile_id = auth.uid() and status = 'pending';
  end if;
end;
$$;

-- Withdraw an invite (its team's manager or an admin).
create or replace function public.cancel_team_invite(invite uuid) returns void
language plpgsql security definer set search_path = public as $$
declare inv public.team_invites;
begin
  select * into inv from public.team_invites where id = invite;
  if inv.id is null or inv.status <> 'pending' or not (public.is_admin() or public.is_manager_of(inv.team_id)) then raise exception 'Invite not found'; end if;
  update public.team_invites set status = 'cancelled', responded_at = now() where id = invite;
end;
$$;

-- Remove a pilot from a team (that team's manager, or an admin). Other team
-- managers and admins can only be moved by an admin.
create or replace function public.remove_from_team(pilot uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = pilot;
  if p.id is null or p.team_id is null then raise exception 'Pilot is not in a team'; end if;
  if not (public.is_admin() or (public.is_manager_of(p.team_id) and not (p.roles && array['team_manager', 'admin']::text[]))) then raise exception 'Not allowed'; end if;
  perform set_config('app.team_change', 'on', true);
  update public.profiles set team_id = null where id = pilot;
  perform set_config('app.team_change', 'off', true);
end;
$$;

-- Pilots signed up by themselves or by their team manager always appear under
-- their own profile name and team, without a seed time. Race managers and
-- admins can enter anything (guests, seed times).
create or replace function public.guard_entry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_run_races() then
    select left(display_name, 40), team_id into new.name, new.team_id from public.profiles where id = new.profile_id;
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

alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.member_private enable row level security;
alter table public.events enable row level security;
alter table public.event_pilots enable row level security;
alter table public.team_invites enable row level security;
alter table public.site_data enable row level security;

-- teams: public read, admins write
drop policy if exists "read teams" on public.teams;
create policy "read teams" on public.teams for select using (true);
drop policy if exists "admins write teams" on public.teams;
create policy "admins write teams" on public.teams for all using (public.is_admin()) with check (public.is_admin());

-- profiles: approved pilots are public; you always see yourself; admins see everyone
drop policy if exists "read profiles" on public.profiles;
create policy "read profiles" on public.profiles for select using (status = 'approved' or id = auth.uid() or public.is_admin());
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
drop policy if exists "admins delete profiles" on public.profiles;

-- private details: yourself and admins
drop policy if exists "read own private" on public.member_private;
create policy "read own private" on public.member_private for select using (id = auth.uid() or public.is_admin());

-- races: public read except drafts; race managers and admins write
drop policy if exists "read events" on public.events;
create policy "read events" on public.events for select using (status <> 'draft' or public.can_run_races());
drop policy if exists "admins write events" on public.events;
drop policy if exists "race managers write events" on public.events;
create policy "race managers write events" on public.events for all using (public.can_run_races()) with check (public.can_run_races());

-- race entries
drop policy if exists "read entries" on public.event_pilots;
create policy "read entries" on public.event_pilots for select using (
  exists (select 1 from public.events e where e.id = event_id and (e.status <> 'draft' or public.can_run_races()))
);
drop policy if exists "admins write entries" on public.event_pilots;
drop policy if exists "race managers write entries" on public.event_pilots;
create policy "race managers write entries" on public.event_pilots for all using (public.can_run_races()) with check (public.can_run_races());
drop policy if exists "sign up for open events" on public.event_pilots;
create policy "sign up for open events" on public.event_pilots for insert with check (
  profile_id = auth.uid() and seed_time is null and public.has_role('pilot')
  and exists (select 1 from public.events e where e.id = event_id and e.status = 'open')
);
drop policy if exists "managers sign up their pilots" on public.event_pilots;
create policy "managers sign up their pilots" on public.event_pilots for insert with check (
  seed_time is null
  and exists (select 1 from public.events e where e.id = event_id and e.status = 'open')
  and exists (select 1 from public.profiles p where p.id = event_pilots.profile_id and p.status = 'approved' and 'pilot' = any (p.roles) and public.is_manager_of(p.team_id))
);
drop policy if exists "managers withdraw their pilots" on public.event_pilots;
create policy "managers withdraw their pilots" on public.event_pilots for delete using (
  exists (select 1 from public.events e where e.id = event_id and e.status = 'open')
  and exists (select 1 from public.profiles p where p.id = event_pilots.profile_id and public.is_manager_of(p.team_id))
);
drop policy if exists "leave open events" on public.event_pilots;
create policy "leave open events" on public.event_pilots for delete using (
  profile_id = auth.uid()
  and exists (select 1 from public.events e where e.id = event_id and e.status = 'open')
);

-- team invites: only the people involved
drop policy if exists "read invites" on public.team_invites;
create policy "read invites" on public.team_invites for select using (
  public.is_approved() and (profile_id = auth.uid() or public.is_manager_of(team_id) or public.is_admin())
);
drop policy if exists "managers invite" on public.team_invites;
create policy "managers invite" on public.team_invites for insert with check (
  (public.is_manager_of(team_id) or public.is_admin())
  and invited_by = auth.uid() and status = 'pending' and responded_at is null
  and exists (select 1 from public.profiles p where p.id = team_invites.profile_id and p.status = 'approved' and p.team_id is distinct from team_invites.team_id)
);
-- No update/delete policies: invites change only through the functions above.

-- leaderboards: public read; only the service key (GitHub Actions) writes
drop policy if exists "read site data" on public.site_data;
create policy "read site data" on public.site_data for select using (key <> 'notify-queue');

-- Trigger functions are never called directly; the invite functions only by logged-in users.
revoke execute on function public.handle_new_user(), public.guard_profile(), public.guard_entry(), public.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.respond_team_invite(uuid, boolean), public.cancel_team_invite(uuid), public.remove_from_team(uuid) from public, anon;
grant execute on function public.respond_team_invite(uuid, boolean), public.cancel_team_invite(uuid), public.remove_from_team(uuid) to authenticated;
