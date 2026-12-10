create table public.player_profiles (
  player_id uuid primary key references auth.users(id) on delete cascade,
  public_id uuid not null unique default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 24 and display_name !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now()
);

create table public.competition_rules (
  id text primary key,
  label text not null,
  version integer not null check (version > 0),
  kind text not null check (kind in ('rep','slot')),
  duration_ms integer not null check (duration_ms between 1000 and 120000),
  max_claims integer not null check (max_claims between 1 and 120),
  points integer not null check (points between 1 and 1000),
  min_cycle_ms integer not null default 0 check (min_cycle_ms >= 0),
  max_cycle_ms integer not null default 0 check (max_cycle_ms >= min_cycle_ms),
  enabled boolean not null default false
);
insert into public.competition_rules
  (id, label, version, kind, duration_ms, max_claims, points, min_cycle_ms, max_cycle_ms)
values ('fitness-squat-standard-45s-solo-v1', 'Bodyweight Squats · 45 sec', 1, 'rep', 45000, 30, 1, 1500, 15000);

create table public.challenge_slots (
  rules_id text not null references public.competition_rules,
  slot_id integer not null check (slot_id >= 0),
  cue_ms integer not null check (cue_ms >= 0),
  impact_ms integer not null check (impact_ms > cue_ms),
  primary key (rules_id, slot_id)
);

create table public.competition_sessions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.player_profiles on delete cascade,
  request_id uuid not null,
  rules_id text not null references public.competition_rules,
  created_at timestamptz not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  deadline_at timestamptz not null,
  state text not null default 'active' check (state in ('active','expired','cancelled','confirmed','unranked')),
  unique (player_id, request_id)
);
create unique index competition_active_player on public.competition_sessions(player_id) where state = 'active';

create table public.competition_events (
  id uuid primary key,
  session_id uuid not null references public.competition_sessions on delete cascade,
  objective integer not null,
  start_ms integer not null,
  end_ms integer not null,
  points integer not null,
  unique (session_id, objective)
);

create table public.competition_results (
  session_id uuid primary key references public.competition_sessions on delete cascade,
  player_id uuid not null references public.player_profiles on delete cascade,
  rules_id text not null references public.competition_rules,
  score integer not null check (score >= 0),
  state text not null check (state in ('confirmed','unranked','cancelled')),
  completed_at timestamptz not null
);
create index competition_history on public.competition_results(player_id, completed_at desc);

-- This public projection contains neither auth IDs nor private result IDs.
create table public.competition_bests (
  rules_id text not null references public.competition_rules,
  public_id uuid not null references public.player_profiles(public_id) on delete cascade,
  display_name text not null,
  score integer not null check (score >= 0),
  achieved_at timestamptz not null,
  primary key (rules_id, public_id)
);
create index competition_board on public.competition_bests(rules_id, score desc, achieved_at, public_id);

alter table public.player_profiles enable row level security;
alter table public.competition_rules enable row level security;
alter table public.challenge_slots enable row level security;
alter table public.competition_sessions enable row level security;
alter table public.competition_events enable row level security;
alter table public.competition_results enable row level security;
alter table public.competition_bests enable row level security;
revoke all on public.player_profiles, public.competition_rules, public.challenge_slots, public.competition_sessions,
  public.competition_events, public.competition_results, public.competition_bests from public, anon, authenticated;
grant select on public.competition_rules, public.challenge_slots, public.competition_bests to anon, authenticated;
grant select on public.player_profiles, public.competition_sessions, public.competition_results to authenticated;
create policy own_profile on public.player_profiles for select to authenticated using (player_id = (select auth.uid()));
create policy own_sessions on public.competition_sessions for select to authenticated using (player_id = (select auth.uid()));
create policy own_results on public.competition_results for select to authenticated using (player_id = (select auth.uid()));
create policy enabled_rules on public.competition_rules for select to anon, authenticated using (enabled);
create policy enabled_slots on public.challenge_slots for select to anon, authenticated using (
  exists (select 1 from public.competition_rules r where r.id = rules_id and r.enabled)
);
create policy enabled_bests on public.competition_bests for select to anon, authenticated using (
  exists (select 1 from public.competition_rules r where r.id = rules_id and r.enabled)
);

create function public.set_player_name(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); name text := trim(p_name); pid uuid;
begin
  if uid is null then raise exception 'authentication required'; end if;
  if name is null or char_length(name) not between 2 and 24 or name ~ '[[:cntrl:]]' then
    raise exception 'invalid display name';
  end if;
  insert into public.player_profiles(player_id, display_name) values (uid, name)
    on conflict (player_id) do update set display_name = excluded.display_name
    returning public_id into pid;
  update public.competition_bests set display_name = name
    where public_id = pid and display_name <> name;
  return pid;
end $$;

create function public.start_solo(p_rules text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.competition_rules; s public.competition_sessions; t timestamptz;
begin
  if uid is null or p_request is null then raise exception 'invalid start request'; end if;
  -- Serialize starts per player, including concurrent retries.
  perform 1 from public.player_profiles where player_id = uid for update;
  if not found then raise exception 'profile required'; end if;
  t := clock_timestamp();
  select * into s from public.competition_sessions where player_id = uid and request_id = p_request;
  if found then
    if s.rules_id <> p_rules or p_rules is null then raise exception 'request payload changed'; end if;
  else
    select * into r from public.competition_rules where id = p_rules and enabled;
    if not found then raise exception 'category unavailable'; end if;
    update public.competition_sessions set state = 'expired'
      where player_id = uid and state = 'active' and deadline_at < t;
    if (select count(*) from public.competition_sessions where player_id = uid and created_at > t - interval '1 minute') >= 8 then
      raise exception 'start rate limit';
    end if;
    insert into public.competition_sessions(player_id, request_id, rules_id, created_at, start_at, end_at, deadline_at)
      values (uid, p_request, r.id, t, t + interval '3 seconds',
        t + interval '3 seconds' + r.duration_ms * interval '1 millisecond',
        t + interval '4.5 seconds' + r.duration_ms * interval '1 millisecond')
      returning * into s;
  end if;
  return jsonb_build_object('session_id', s.id, 'rules_id', s.rules_id, 'start_at', s.start_at,
    'end_at', s.end_at, 'deadline_at', s.deadline_at, 'state', s.state, 'server_time', clock_timestamp());
end $$;

create function public.claim_solo(p_session uuid, p_event uuid, p_version integer, p_kind text,
  p_objective integer, p_start_ms integer, p_end_ms integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare s public.competition_sessions; r public.competition_rules; e public.competition_events;
  slot public.challenge_slots; sequence integer; previous_end integer; t timestamptz; expected timestamptz;
begin
  if auth.uid() is null or p_event is null or p_version is null or p_kind is null or
    p_objective is null or p_start_ms is null or p_end_ms is null then raise exception 'invalid event'; end if;
  select * into s from public.competition_sessions where id = p_session and player_id = auth.uid() for update;
  if not found then raise exception 'session unavailable'; end if;
  select * into r from public.competition_rules where id = s.rules_id;
  if p_version <> r.version or p_kind <> r.kind then raise exception 'wrong rules'; end if;
  select * into e from public.competition_events where id = p_event;
  if found then
    if e.session_id <> p_session or e.objective <> p_objective or e.start_ms <> p_start_ms or e.end_ms <> p_end_ms then
      raise exception 'event payload changed';
    end if;
    return e.points;
  end if;
  t := clock_timestamp();
  if not r.enabled or s.state <> 'active' or t > s.deadline_at or
    p_start_ms < 0 or p_end_ms < p_start_ms or p_end_ms > r.duration_ms then raise exception 'outside active round'; end if;
  if r.kind = 'rep' then
    select count(*), coalesce(max(end_ms),0) into sequence, previous_end
      from public.competition_events where session_id = s.id;
    if p_objective <> sequence + 1 or sequence >= r.max_claims or p_start_ms < previous_end or
      p_end_ms - p_start_ms not between r.min_cycle_ms and r.max_cycle_ms then raise exception 'invalid repetition'; end if;
    expected := s.start_at + p_end_ms * interval '1 millisecond';
  else
    select * into slot from public.challenge_slots where rules_id = r.id and slot_id = p_objective;
    if not found or p_objective >= r.max_claims or p_start_ms < slot.cue_ms or p_end_ms <> slot.impact_ms then
      raise exception 'invalid slot';
    end if;
    expected := s.start_at + slot.impact_ms * interval '1 millisecond';
  end if;
  if t < expected - interval '150 milliseconds' or t > expected + interval '1 second' then
    raise exception 'event arrived outside receipt window';
  end if;
  insert into public.competition_events values (p_event, s.id, p_objective, p_start_ms, p_end_ms, r.points);
  return r.points;
end $$;

create function public.finish_solo(p_session uuid, p_claims integer, p_coverage integer, p_max_gap integer, p_cancel boolean,
  p_complete boolean) returns public.competition_results
language plpgsql security definer set search_path = '' as $$
declare s public.competition_sessions; r public.competition_rules; result public.competition_results;
  profile public.player_profiles; n integer; points integer; t timestamptz; outcome text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  -- Follow start_solo's lock order.
  select * into profile from public.player_profiles where player_id = auth.uid() for update;
  select * into s from public.competition_sessions where id = p_session and player_id = auth.uid() for update;
  if not found then raise exception 'session unavailable'; end if;
  select * into result from public.competition_results where session_id = s.id;
  if found then return result; end if;
  select * into r from public.competition_rules where id = s.rules_id;
  t := clock_timestamp();
  if p_cancel is null or p_complete is null or p_claims is null or p_coverage is null or p_max_gap is null or
     p_claims not between 0 and r.max_claims or p_coverage not between 0 and 10000 or p_max_gap not between 0 and r.duration_ms then
    raise exception 'invalid finish summary';
  end if;
  if not p_cancel and t < s.end_at then raise exception 'round still running'; end if;
  select count(*), coalesce(sum(e.points),0) into n, points from public.competition_events e where session_id = s.id;
  outcome := case when p_cancel then 'cancelled'
    when r.enabled and p_complete and n = p_claims and p_coverage >= 9500 and p_max_gap <= 500
      then 'confirmed' else 'unranked' end;
  insert into public.competition_results values (s.id, s.player_id, s.rules_id, points, outcome, t) returning * into result;
  update public.competition_sessions set state = outcome where id = s.id;
  if outcome = 'confirmed' then
    insert into public.competition_bests as b values (s.rules_id, profile.public_id, profile.display_name, points, t)
      on conflict (rules_id, public_id) do update set score = excluded.score, achieved_at = excluded.achieved_at,
        display_name = excluded.display_name where excluded.score > b.score;
  end if;
  return result;
end $$;

create function public.get_leaderboard(p_rules text, p_limit integer default 20, p_offset integer default 0)
returns table ("position" bigint, public_id uuid, display_name text, score integer, achieved_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select rank() over (order by b.score desc), b.public_id, b.display_name, b.score, b.achieved_at
  from public.competition_bests b where b.rules_id = p_rules
  order by b.score desc, b.achieved_at, b.public_id
  limit greatest(1,least(p_limit,50)) offset greatest(0,least(p_offset,5000));
$$;

revoke execute on function public.set_player_name(text), public.start_solo(text,uuid),
  public.claim_solo(uuid,uuid,integer,text,integer,integer,integer), public.finish_solo(uuid,integer,integer,integer,boolean,boolean),
  public.get_leaderboard(text,integer,integer) from public, anon, authenticated;
grant execute on function public.set_player_name(text), public.start_solo(text,uuid),
  public.claim_solo(uuid,uuid,integer,text,integer,integer,integer), public.finish_solo(uuid,integer,integer,integer,boolean,boolean) to authenticated;
grant execute on function public.get_leaderboard(text,integer,integer) to anon, authenticated;
do $$ begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.competition_bests;
  end if;
end $$;
