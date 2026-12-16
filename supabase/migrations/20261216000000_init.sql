-- 28 Days Challenge: schema, access rules and helper functions.
-- Timestamps stay as epoch milliseconds (bigint) and days as 'YYYY-MM-DD' UTC
-- keys, exactly as the app has always stored them.

-- ---------------------------------------------------------------- tables

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'User',
  email text not null default '',
  color text not null default '#4f46e5',
  -- id of the same account in the old Firebase project (set by the import)
  firebase_uid text unique,
  -- the one account whose challenges the Home Screen widget shows
  widget boolean not null default false
);
create unique index profiles_single_widget on public.profiles ((true)) where widget;

create table public.challenges (
  id text primary key default replace(gen_random_uuid()::text, '-', ''),
  title text not null,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  start_date bigint not null,
  end_date bigint not null,
  participants uuid[] not null default '{}',
  challenges jsonb not null default '[]'::jsonb
);
create index challenges_participants on public.challenges using gin (participants);
create index challenges_created_by on public.challenges (created_by);

create table public.completions (
  id uuid primary key default gen_random_uuid(),
  challenge_id text not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day text not null,
  item_id text not null,
  completed boolean not null default true,
  completed_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  unique (challenge_id, user_id, day, item_id)
);
create index completions_user on public.completions (user_id);

create table public.notification_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  tokens text[] not null default '{}',
  challenge_ids text[] not null default '{}',
  reminders_enabled boolean not null default false,
  time_zone text,
  last_active_date text,
  last_notified_date text
);

-- Used only by scripts/notifications/send.js (service role).
create table public.notification_state (
  challenge_id text primary key references public.challenges (id) on delete cascade,
  known_participants uuid[] not null default '{}'
);

-- ------------------------------------------------------- helper functions

-- A profile row for every new account.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, email, color, firebase_uid)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'User'),
    coalesce(new.email, ''),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'color', ''),
      (array['#4f46e5', '#ef4444', '#16a34a', '#f59e0b', '#06b6d4', '#8b5cf6', '#ec4899', '#6366f1', '#f97316', '#14b8a6'])[1 + floor(random() * 10)::int]
    ),
    nullif(new.raw_user_meta_data ->> 'firebase_uid', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- True when the signed-in user and `other` take part in the same challenge.
create function public.shares_challenge(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.challenges c
    where c.participants @> array[(select auth.uid()), other]
  );
$$;

create function public.is_participant(p_challenge text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.challenges c
    where c.id = p_challenge and c.participants @> array[(select auth.uid())]
  );
$$;

-- Anyone signed in who has the link (the id) can look a challenge up, as before.
create function public.get_challenge(p_id text) returns setof public.challenges
language sql stable security definer set search_path = '' as $$
  select c.* from public.challenges c
  where c.id = p_id and (select auth.uid()) is not null;
$$;

-- Join a challenge from its invite link.
create function public.join_challenge(p_id text) returns setof public.challenges
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'User not authenticated'; end if;
  update public.challenges c set participants = array_append(c.participants, me)
  where c.id = p_id and not (c.participants @> array[me]);
  return query select c.* from public.challenges c where c.id = p_id;
end $$;

-- Profiles of everyone in a challenge (for people who opened its link).
create function public.get_profiles(p_ids uuid[]) returns setof public.profiles
language sql stable security definer set search_path = '' as $$
  select p.* from public.profiles p
  where p.id = any (p_ids)
    and (p.id = (select auth.uid()) or public.shares_challenge(p.id));
$$;

-- Tick or untick one item of one day for the signed-in user.
create function public.toggle_completion(p_challenge text, p_day text, p_item text)
returns setof public.completions
language sql security invoker set search_path = '' as $$
  insert into public.completions (challenge_id, user_id, day, item_id, completed, completed_at)
  values (p_challenge, (select auth.uid()), p_day, p_item, true, (extract(epoch from now()) * 1000)::bigint)
  on conflict (challenge_id, user_id, day, item_id)
  do update set completed = not public.completions.completed, completed_at = excluded.completed_at
  returning *;
$$;

-- ------------------------------------------------------------ access rules

alter table public.profiles enable row level security;
alter table public.challenges enable row level security;
alter table public.completions enable row level security;
alter table public.notification_settings enable row level security;
alter table public.notification_state enable row level security;

create policy "read own and fellow participants" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_challenge(id));
create policy "insert own profile" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "read own challenges" on public.challenges for select to authenticated
  using (participants @> array[(select auth.uid())] or created_by = (select auth.uid()));
create policy "create challenges" on public.challenges for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "creator updates" on public.challenges for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy "creator deletes" on public.challenges for delete to authenticated
  using (created_by = (select auth.uid()));

create policy "participants read completions" on public.completions for select to authenticated
  using (public.is_participant(challenge_id));
create policy "tick own items" on public.completions for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_participant(challenge_id));
create policy "change own ticks" on public.completions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.is_participant(challenge_id));

create policy "own reminder settings" on public.notification_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- notification_state: no policies, only the service role reads and writes it.

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.shares_challenge(uuid) from public, anon;
revoke execute on function public.is_participant(text) from public, anon;
revoke execute on function public.get_challenge(text) from public, anon;
revoke execute on function public.join_challenge(text) from public, anon;
revoke execute on function public.get_profiles(uuid[]) from public, anon;
revoke execute on function public.toggle_completion(text, text, text) from public, anon;
grant execute on function public.shares_challenge(uuid), public.is_participant(text), public.get_challenge(text), public.join_challenge(text), public.get_profiles(uuid[]), public.toggle_completion(text, text, text) to authenticated;

-- ------------------------------------------------- Home Screen widget API
-- Called by the owner's Claude widget through the Supabase connector (as the
-- database owner), never by the app: nobody else may execute these.

-- Active challenges of the widget account, with today's and yesterday's ticks.
create function public.widget_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select p.id from public.profiles p where p.widget limit 1),
  d as (
    select to_char(now() at time zone 'utc', 'YYYY-MM-DD') as today,
           to_char((now() at time zone 'utc') - interval '1 day', 'YYYY-MM-DD') as yesterday,
           (extract(epoch from now()) * 1000)::bigint as now_ms
  ),
  act as (
    select c.*,
           to_char(to_timestamp(c.start_date / 1000.0) at time zone 'utc', 'YYYY-MM-DD') as first_day,
           to_char(to_timestamp(c.end_date / 1000.0) at time zone 'utc', 'YYYY-MM-DD') as last_day
    from public.challenges c, me
    where c.participants @> array[me.id]
  )
  select jsonb_build_object(
    'linked', exists (select 1 from me),
    'today', d.today,
    'yesterday', d.yesterday,
    'challenges', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'title', a.title,
        'day', (d.today::date - a.first_day::date) + 1,
        'days', (a.last_day::date - a.first_day::date) + 1,
        'hasYesterday', d.yesterday >= a.first_day,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', i.item ->> 'id',
            'label', i.item ->> 'label',
            'today', exists (select 1 from public.completions k, me where k.challenge_id = a.id and k.user_id = me.id and k.day = d.today and k.item_id = i.item ->> 'id' and k.completed),
            'yesterday', exists (select 1 from public.completions k, me where k.challenge_id = a.id and k.user_id = me.id and k.day = d.yesterday and k.item_id = i.item ->> 'id' and k.completed)
          ) order by i.n)
          from jsonb_array_elements(a.challenges) with ordinality as i (item, n)
        ), '[]'::jsonb)
      ) order by a.created_at desc)
      from (select * from act where act.first_day <= d.today and act.last_day >= d.today order by act.created_at desc limit 3) a
    ), '[]'::jsonb)
  )
  from d;
$$;

-- Tick or untick one item for today or yesterday, then return the new status.
create function public.widget_toggle(p_challenge text, p_day text, p_item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select p.id from public.profiles p where p.widget limit 1);
  today text := to_char(now() at time zone 'utc', 'YYYY-MM-DD');
  yesterday text := to_char((now() at time zone 'utc') - interval '1 day', 'YYYY-MM-DD');
begin
  if me is null then raise exception 'No account is linked to the widget'; end if;
  if p_day not in (today, yesterday) then raise exception 'Only today and yesterday can be changed'; end if;
  if not exists (
    select 1 from public.challenges c
    where c.id = p_challenge and c.participants @> array[me]
      and exists (select 1 from jsonb_array_elements(c.challenges) i where i ->> 'id' = p_item)
  ) then raise exception 'Unknown challenge or item'; end if;
  insert into public.completions (challenge_id, user_id, day, item_id, completed, completed_at)
  values (p_challenge, me, p_day, p_item, true, (extract(epoch from now()) * 1000)::bigint)
  on conflict (challenge_id, user_id, day, item_id)
  do update set completed = not public.completions.completed, completed_at = excluded.completed_at;
  return public.widget_status();
end $$;

revoke execute on function public.widget_status() from public, anon, authenticated;
revoke execute on function public.widget_toggle(text, text, text) from public, anon, authenticated;
