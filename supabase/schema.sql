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
-- Team logo: a path in the public "team-logos" storage bucket (never a free URL).
alter table public.teams add column if not exists logo_path text check (logo_path ~ '^(teams|requests)/[0-9a-f-]{36}/[A-Za-z0-9_-]{1,40}\.(png|jpg|jpeg|webp)$');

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
-- How the member signs in, and their email for email accounts (admins only).
alter table public.member_private add column if not exists provider text;
alter table public.member_private add column if not exists email text;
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
  format text not null check (format in ('bump_up', 'single_elim', 'double_elim', 'points', 'round_robin', 'time_trial')),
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
-- Upgrade: race formats added later (double_elim, round_robin). Team relays are any format with settings.relay.
alter table public.events drop constraint if exists events_format_check;
update public.events set format = 'points', settings = settings || '{"relay": true, "teamSize": 3}'::jsonb where format = 'team_relay';
alter table public.events add constraint events_format_check check (format in ('bump_up', 'single_elim', 'double_elim', 'points', 'round_robin', 'time_trial'));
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
  provider text := coalesce(new.raw_app_meta_data->>'provider', '');
  is_email boolean := provider = 'email';
  name text := case when is_discord
    then coalesce(meta->'custom_claims'->>'global_name', meta->>'full_name', meta->>'name', meta->>'user_name', 'Pilot')
    else coalesce(meta->>'display_name', split_part(coalesce(new.email, ''), '@', 1), 'Pilot') end;
  avatar text := meta->>'avatar_url';
  first_admin boolean;
begin
  -- Email accounts get a profile only once the address is confirmed (no junk from unconfirmed sign-ups).
  if tg_op = 'UPDATE' and (old.email_confirmed_at is not null or new.email_confirmed_at is null) then return new; end if;
  if is_email and new.email_confirmed_at is null then return new; end if;
  perform pg_advisory_xact_lock(424242); -- two simultaneous first logins can't both become admin
  first_admin := is_discord and not exists (select 1 from public.profiles where 'admin' = any (roles));
  if not is_discord or (avatar is not null and avatar !~ '^https://cdn\.discordapp\.com/') then avatar := null; end if;
  -- Keep names plain: no control characters, no leading @ (no fake mentions).
  name := regexp_replace(regexp_replace(coalesce(name, ''), '[[:cntrl:]]', '', 'g'), '^@+', '');
  insert into public.profiles (id, display_name, avatar_url, roles, status)
  values (
    new.id,
    left(coalesce(nullif(trim(name), ''), 'Pilot'), 40),
    avatar,
    case when first_admin then '{pilot,admin}'::text[] else '{pilot}'::text[] end,
    -- Discord and email accounts wait for an admin; any other kind of account is blocked.
    -- Only the very first Discord account becomes admin automatically.
    case when first_admin then 'approved' when is_discord or is_email then 'pending' else 'blocked' end
  )
  on conflict (id) do nothing;
  insert into public.member_private (id, discord_name, provider, email)
  values (new.id, case when is_discord then left(coalesce(meta->>'name', meta->>'user_name'), 60) end, provider, case when is_email then new.email end)
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
-- Accounts that logged in before this script ran have no profile yet: add them now
-- (the earliest Discord account becomes admin if there is no admin).
do $backfill$
declare first_discord uuid;
begin
  select u.id into first_discord from auth.users u where u.raw_app_meta_data->>'provider' = 'discord' order by u.created_at limit 1;
  insert into public.profiles (id, display_name, avatar_url, roles, status)
  select u.id,
         left(coalesce(nullif(trim(coalesce(u.raw_user_meta_data->'custom_claims'->>'global_name', u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name')), ''), 'Pilot'), 40),
         case when u.raw_user_meta_data->>'avatar_url' ~ '^https://cdn\.discordapp\.com/' then u.raw_user_meta_data->>'avatar_url' end,
         case when u.id = first_discord and not exists (select 1 from public.profiles where 'admin' = any (roles)) then '{pilot,admin}'::text[] else '{pilot}'::text[] end,
         case when u.id = first_discord and not exists (select 1 from public.profiles where 'admin' = any (roles)) then 'approved' else 'pending' end
  from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id)
    and (u.raw_app_meta_data->>'provider' = 'discord' or (u.raw_app_meta_data->>'provider' = 'email' and u.email_confirmed_at is not null));
  insert into public.member_private (id, discord_name, provider, email)
  select u.id, case when u.raw_app_meta_data->>'provider' = 'discord' then left(u.raw_user_meta_data->>'name', 60) end,
         u.raw_app_meta_data->>'provider', case when u.raw_app_meta_data->>'provider' = 'email' then u.email end
  from auth.users u join public.profiles p on p.id = u.id
  on conflict (id) do update set provider = excluded.provider, email = coalesce(public.member_private.email, excluded.email);
end
$backfill$;
drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row execute function public.handle_new_user();

-- Profile changes: roles and approval only by admins; team only via invites,
-- team managers' functions or admins; identity fields never by the member.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and not public.is_admin() then
    raise exception 'Only admins can change roles or approvals';
  end if;
  if new.roles is distinct from old.roles and not public.is_admin()
     and coalesce(current_setting('app.role_change', true), '') <> 'on' then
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

-- Hand the team manager role to another pilot of the same team (the current
-- manager, or an admin). The giver stops being team manager.
create or replace function public.hand_over_team_manager(target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.profiles; t public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  select * into t from public.profiles where id = target;
  if t.id is null or t.id = me.id then raise exception 'Pick another pilot'; end if;
  if me.team_id is null or not public.is_manager_of(me.team_id) then raise exception 'Only a team manager can hand over the team'; end if;
  if t.team_id is distinct from me.team_id or t.status <> 'approved' then raise exception 'The new manager has to be an approved pilot in your team'; end if;
  perform set_config('app.role_change', 'on', true);
  update public.profiles set roles = array(select distinct unnest(roles || array['team_manager'])) where id = t.id;
  update public.profiles set roles = array_remove(roles, 'team_manager') where id = me.id;
  perform set_config('app.role_change', 'off', true);
end;
$$;

-- A team manager (or an admin) makes another approved pilot of the same team a team
-- manager too. A team can have as many managers as it likes.
create or replace function public.add_team_manager(target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.profiles;
begin
  select * into t from public.profiles where id = target;
  if t.id is null or t.team_id is null then raise exception 'Pick a pilot in your team'; end if;
  if not (public.is_admin() or public.is_manager_of(t.team_id)) then raise exception 'Only a manager of this team can add managers'; end if;
  if t.status <> 'approved' then raise exception 'The new manager has to be an approved pilot'; end if;
  perform set_config('app.role_change', 'on', true);
  update public.profiles set roles = array(select distinct unnest(roles || array['team_manager'])) where id = t.id;
  perform set_config('app.role_change', 'off', true);
end;
$$;

-- Requests for a new team. Any approved pilot can ask; an admin approves.
create table if not exists public.team_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 40),
  tag text check (char_length(tag) <= 6),
  color text not null default '#7c5cff' check (color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path text check (logo_path ~ '^requests/[0-9a-f-]{36}/[A-Za-z0-9_-]{1,40}\.(png|jpg|jpeg|webp)$'),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  team_id uuid references public.teams (id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index if not exists team_requests_one_pending on public.team_requests (requested_by) where status = 'pending';

-- Admin decision. Approving creates the team, moves the pilot into it and
-- makes them its team manager (on top of their other roles).
create or replace function public.review_team_request(request uuid, approve boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.team_requests; new_team uuid;
begin
  if not public.is_admin() then raise exception 'Only admins review team requests'; end if;
  select * into r from public.team_requests where id = request for update;
  if r.id is null or r.status <> 'pending' then raise exception 'Request not found'; end if;
  if not approve then
    update public.team_requests set status = 'rejected', reviewed_at = now() where id = request;
    return null;
  end if;
  insert into public.teams (name, tag, color, logo_path) values (r.name, r.tag, r.color, r.logo_path) returning id into new_team;
  update public.profiles set team_id = new_team, roles = array(select distinct unnest(roles || array['team_manager'])) where id = r.requested_by;
  update public.team_invites set status = 'cancelled', responded_at = now() where profile_id = r.requested_by and status = 'pending';
  update public.team_requests set status = 'approved', reviewed_at = now(), team_id = new_team where id = request;
  return new_team;
end;
$$;

-- Withdraw your own pending request.
create or replace function public.cancel_team_request(request uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.team_requests set status = 'cancelled', reviewed_at = now() where id = request and requested_by = auth.uid() and status = 'pending';
  if not found then raise exception 'Request not found'; end if;
end;
$$;

-- Set or clear a team's logo (its team manager, or an admin). The file must be
-- in that team's folder of the logo bucket.
create or replace function public.set_team_logo(team uuid, path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_manager_of(team)) then raise exception 'Only the team manager or an admin can change the logo'; end if;
  if path is not null and path not like 'teams/' || team::text || '/%' then raise exception 'Upload the logo to the team''s folder'; end if;
  update public.teams set logo_path = path where id = team;
end;
$$;

-- Who may upload into a logo folder: "teams/<team id>" for that team's manager
-- or an admin, "requests/<user id>" for that approved pilot.
create or replace function public.can_upload_logo(object_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[] := string_to_array(object_name, '/'); id uuid;
begin
  if array_length(parts, 1) <> 3 or parts[3] !~ '^[A-Za-z0-9_-]{1,40}\.(png|jpg|jpeg|webp)$' then return false; end if;
  begin id := parts[2]::uuid; exception when others then return false; end;
  if parts[1] = 'teams' then return public.is_admin() or public.is_manager_of(id); end if;
  if parts[1] = 'requests' then return id = auth.uid() and public.is_approved(); end if;
  return false;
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

-- team requests: the requester and admins read; pilots create their own; changes only through the functions above
alter table public.team_requests enable row level security;
drop policy if exists "read team requests" on public.team_requests;
create policy "read team requests" on public.team_requests for select using (requested_by = auth.uid() or public.is_admin());
drop policy if exists "pilots request teams" on public.team_requests;
create policy "pilots request teams" on public.team_requests for insert with check (
  requested_by = auth.uid() and public.is_approved() and public.has_role('pilot')
  and status = 'pending' and team_id is null and reviewed_at is null
  and (logo_path is null or logo_path like 'requests/' || auth.uid()::text || '/%')
);

-- Team logo files: Supabase Storage bucket, public to read, small images only (no SVG).
do $storage$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No storage schema here: skipping the team-logos bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('team-logos', 'team-logos', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do update set public = true, file_size_limit = 524288, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];
  execute 'drop policy if exists "team logos read" on storage.objects';
  execute $p$create policy "team logos read" on storage.objects for select using (bucket_id = 'team-logos')$p$;
  execute 'drop policy if exists "team logos upload" on storage.objects';
  execute $p$create policy "team logos upload" on storage.objects for insert to authenticated with check (bucket_id = 'team-logos' and public.can_upload_logo(name))$p$;
  execute 'drop policy if exists "team logos replace" on storage.objects';
  execute $p$create policy "team logos replace" on storage.objects for update to authenticated using (bucket_id = 'team-logos' and public.can_upload_logo(name)) with check (bucket_id = 'team-logos' and public.can_upload_logo(name))$p$;
  execute 'drop policy if exists "team logos delete" on storage.objects';
  execute $p$create policy "team logos delete" on storage.objects for delete to authenticated using (bucket_id = 'team-logos' and public.can_upload_logo(name))$p$;
end
$storage$;

-- leaderboards: public read; only the service key (GitHub Actions) writes
drop policy if exists "read site data" on public.site_data;
create policy "read site data" on public.site_data for select using (key <> 'notify-queue');

-- ---------------------------------------------------------------- leaderboard tracks
-- Which VelociDrone tracks get a leaderboard. Race managers and admins add and edit them;
-- only admins remove them, and "remove" only sets removed_at, so a track (and its saved
-- leaderboard) can be restored. Nobody can delete rows through the API.
create table if not exists public.leaderboard_tracks (
  track_id integer primary key check (track_id > 0),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  official boolean not null default true,
  race_mode integer not null default 6 check (race_mode in (3, 6, 10)),
  quad_class text check (quad_class is null or char_length(quad_class) between 1 and 60),
  sort integer not null default 0,
  added_by uuid references auth.users (id) on delete set null,
  removed_at timestamptz,
  removed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- FRL leaderboard badges (record, top 3) on a track count only once this many FRL pilots have a time on it.
alter table public.leaderboard_tracks add column if not exists min_pilots integer not null default 0 check (min_pilots between 0 and 1000);

create or replace function public.guard_leaderboard_track() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.removed_at := null; new.removed_by := null;
    new.added_by := auth.uid();
  else
    if new.track_id <> old.track_id then raise exception 'The track id of a leaderboard can''t change. Add the other track instead.'; end if;
    new.added_by := old.added_by; new.created_at := old.created_at;
    if new.removed_at is distinct from old.removed_at then
      if auth.uid() is not null and not public.is_admin() then
        raise exception 'Only an admin can remove or restore a leaderboard track.';
      end if;
      new.removed_by := case when new.removed_at is null then null else auth.uid() end;
    else
      new.removed_by := old.removed_by;
    end if;
    new.updated_at := now();
  end if;
  new.name := btrim(new.name);
  -- VelociDrone allows 6 leaderboard reads a minute: keep every update run short.
  if new.removed_at is null and (select count(*) from public.leaderboard_tracks t
      where t.removed_at is null and t.track_id <> new.track_id) >= 12 then
    raise exception 'At most 12 leaderboard tracks at a time. Ask an admin to remove one first.';
  end if;
  return new;
end;
$$;
drop trigger if exists leaderboard_tracks_guard on public.leaderboard_tracks;
create trigger leaderboard_tracks_guard before insert or update on public.leaderboard_tracks
  for each row execute function public.guard_leaderboard_track();

alter table public.leaderboard_tracks enable row level security;
drop policy if exists "read leaderboard tracks" on public.leaderboard_tracks;
create policy "read leaderboard tracks" on public.leaderboard_tracks for select using (true);
drop policy if exists "race managers add leaderboard tracks" on public.leaderboard_tracks;
create policy "race managers add leaderboard tracks" on public.leaderboard_tracks for insert
  with check (public.can_run_races());
drop policy if exists "race managers edit leaderboard tracks" on public.leaderboard_tracks;
-- Race managers edit tracks that are on the board; removed ones are for admins to restore.
create policy "race managers edit leaderboard tracks" on public.leaderboard_tracks for update
  using (public.is_admin() or (public.can_run_races() and removed_at is null))
  with check (public.can_run_races());

-- Trigger functions are never called directly; the invite functions only by logged-in users.
revoke execute on function public.handle_new_user(), public.guard_profile(), public.guard_entry(), public.touch_updated_at(), public.guard_leaderboard_track() from public, anon, authenticated;
revoke execute on function public.respond_team_invite(uuid, boolean), public.cancel_team_invite(uuid), public.remove_from_team(uuid) from public, anon;
grant execute on function public.respond_team_invite(uuid, boolean), public.cancel_team_invite(uuid), public.remove_from_team(uuid) to authenticated;
revoke execute on function public.hand_over_team_manager(uuid), public.add_team_manager(uuid), public.review_team_request(uuid, boolean), public.cancel_team_request(uuid), public.set_team_logo(uuid, text), public.can_upload_logo(text) from public, anon;
grant execute on function public.hand_over_team_manager(uuid), public.add_team_manager(uuid), public.review_team_request(uuid, boolean), public.cancel_team_request(uuid), public.set_team_logo(uuid, text), public.can_upload_logo(text) to authenticated;

-- ---------------------------------------------------------------- table access
-- Achievement log: every badge a pilot or team has held, with when it was earned and,
-- for one that no longer applies, when it was lost. Written only by the update job
-- (service role); everyone can read it.
create table if not exists public.achievement_log (
  id bigint generated always as identity primary key,
  subject_type text not null check (subject_type in ('pilot', 'team')),
  subject_id uuid not null,
  badge_id text not null check (char_length(badge_id) between 1 and 80),
  name text not null check (char_length(name) between 1 and 80),
  icon text not null default '🎖️' check (char_length(icon) <= 16),
  event_id uuid,
  earned_at timestamptz not null default now(),
  lost_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists achievement_log_open on public.achievement_log (subject_type, subject_id, badge_id) where lost_at is null;
alter table public.achievement_log enable row level security;
drop policy if exists "read achievements" on public.achievement_log;
create policy "read achievements" on public.achievement_log for select using (true);

-- Pilot chat: one league room plus a room per race ("event:<race id>"). Only approved
-- members can read or write; you delete your own messages, admins delete any.
-- At most one message every 5 seconds per member (checked in the database).
create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  room text not null default 'league' check (room = 'league' or room ~ '^event:[0-9a-f-]{36}$'),
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_room on public.chat_messages (room, created_at desc);
alter table public.chat_messages enable row level security;
drop policy if exists "members read chat" on public.chat_messages;
create policy "members read chat" on public.chat_messages for select using (public.is_approved());
drop policy if exists "members write chat" on public.chat_messages;
create policy "members write chat" on public.chat_messages for insert with check (public.is_approved() and profile_id = auth.uid());
drop policy if exists "delete own or admin chat" on public.chat_messages;
create policy "delete own or admin chat" on public.chat_messages for delete using (profile_id = auth.uid() or public.is_admin());
create or replace function public.chat_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now();
  new.body := btrim(new.body);
  if exists (select 1 from public.chat_messages where profile_id = new.profile_id and created_at > now() - interval '5 seconds') then
    raise exception 'Slow down: one message every 5 seconds.';
  end if;
  if new.room <> 'league' and not exists (select 1 from public.events where id = substr(new.room, 7)::uuid) then
    raise exception 'No such race.';
  end if;
  return new;
end $$;
drop trigger if exists chat_guard on public.chat_messages;
create trigger chat_guard before insert on public.chat_messages for each row execute function public.chat_guard();
revoke all on function public.chat_guard() from public, anon, authenticated;

-- Newer Supabase projects don't grant table access to the API roles automatically.
-- Grants say which kind of statement a role may run at all; the row level security
-- policies above decide which rows. Nothing here widens what the policies allow.
grant usage on schema public to anon, authenticated, service_role;
revoke all on public.teams, public.profiles, public.member_private, public.events, public.event_pilots,
  public.team_invites, public.team_requests, public.site_data, public.leaderboard_tracks, public.achievement_log, public.chat_messages from anon, authenticated;
-- Visitors: read only.
grant select on public.teams, public.profiles, public.events, public.event_pilots, public.site_data, public.leaderboard_tracks, public.achievement_log to anon;
-- Logged-in members: read, plus the writes their policies allow.
grant select on public.teams, public.profiles, public.member_private, public.events, public.event_pilots,
  public.team_invites, public.team_requests, public.site_data, public.leaderboard_tracks, public.achievement_log to authenticated;
-- Leaderboard tracks: add and edit only; "remove" is an update (admins), never a delete.
grant insert, update on public.leaderboard_tracks to authenticated;
grant update on public.profiles to authenticated;
grant insert, update, delete on public.teams, public.events, public.event_pilots to authenticated;
grant insert on public.team_invites, public.team_requests to authenticated;
-- Chat: members read, write and delete (policies above say whose).
grant select, insert, delete on public.chat_messages to authenticated;
-- The GitHub Actions jobs (secret key) bypass row level security by design.
grant all on all tables in schema public to service_role;
-- Policy helpers are called while checking rows, for every role.
grant execute on function public.has_role(text), public.is_admin(), public.is_approved(), public.can_run_races(), public.is_manager_of(uuid) to anon, authenticated, service_role;
