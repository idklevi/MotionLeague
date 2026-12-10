-- Validation is closed by default. An administrator allows the two test accounts.
create table public.duel_access (
  player_id uuid primary key references public.player_profiles on delete cascade
);
create table public.duel_rooms (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.player_profiles on delete cascade,
  guest uuid references public.player_profiles on delete cascade,
  code text not null unique,
  token_hash text not null unique,
  rules_id text not null references public.competition_rules,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp() + interval '25 minutes',
  host_ping timestamptz not null default clock_timestamp(),
  guest_ping timestamptz
);
create table public.duel_rounds (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.duel_rooms on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  start_at timestamptz,
  end_at timestamptz,
  host_ready boolean not null default false,
  guest_ready boolean not null default false,
  host_ready_at timestamptz,
  guest_ready_at timestamptz,
  host_finish boolean not null default false,
  guest_finish boolean not null default false,
  state text not null default 'lobby' check (state in ('lobby','scheduled','complete','cancelled')),
  winner uuid
);
create index duel_history on public.duel_rounds(room_id,created_at desc);
create table public.duel_claims (
  id uuid primary key,
  round_id uuid not null references public.duel_rounds on delete cascade,
  player_id uuid not null references public.player_profiles on delete cascade,
  objective integer not null,
  start_ms integer not null,
  end_ms integer not null,
  points integer not null,
  unique(round_id,player_id,objective)
);
create table public.duel_join_attempts (
  player_id uuid primary key references public.player_profiles on delete cascade,
  since timestamptz not null,
  count integer not null
);
create table public.duel_signals (
  room_id uuid primary key references public.duel_rooms on delete cascade,
  host uuid not null,
  guest uuid,
  revision bigint not null default 1
);
alter table public.duel_access enable row level security;
alter table public.duel_rooms enable row level security;
alter table public.duel_rounds enable row level security;
alter table public.duel_claims enable row level security;
alter table public.duel_join_attempts enable row level security;
alter table public.duel_signals enable row level security;
revoke all on public.duel_access, public.duel_rooms, public.duel_rounds, public.duel_claims,
  public.duel_join_attempts, public.duel_signals from public, anon, authenticated;
grant select on public.duel_access, public.duel_signals to authenticated;
create policy own_duel_access on public.duel_access for select to authenticated using (player_id = (select auth.uid()));
create policy member_duel_signal on public.duel_signals for select to authenticated using (
  (select auth.uid()) in (host,guest) and exists (select 1 from public.duel_access where player_id = (select auth.uid()))
);
do $$ begin
  if exists (select 1 from pg_catalog.pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.duel_signals;
  end if;
end $$;

create function public.duel_command(p_action text, p_room uuid default null, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); received timestamptz := clock_timestamp(); t timestamptz;
  room public.duel_rooms; round public.duel_rounds; rule public.competition_rules; claim public.duel_claims;
  token text; code text; bytes bytea; alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i integer; attempts integer; host_side boolean; changed boolean := false; result jsonb;
  event_id uuid; objective integer; first_ms integer; last_ms integer; points integer;
  count_claims integer; last_claim integer; host_score integer; guest_score integer;
  cue integer; impact integer; expected timestamptz; other_ping timestamptz;
begin
  if uid is null or not exists (select 1 from public.duel_access where player_id=uid) then
    raise exception 'Private validation access required';
  end if;
  if p_action = 'create' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 8));
    delete from public.duel_rooms where expires_at < received - interval '30 days';
    if (select count(*) from public.duel_rooms where host=uid and created_at > received-interval '30 minutes') >= 6 then
      raise exception 'Room creation rate limit';
    end if;
    select * into rule from public.competition_rules where id=p_data->>'rules'
      and id in ('fitness-squat-standard-45s-solo-v1','obstacle-run-v1');
    if not found then raise exception 'Unsupported private game'; end if;
    -- UUID randomness is sufficient for the code; two UUIDs provide >128 random bits for the link.
    bytes := pg_catalog.uuid_send(gen_random_uuid());
    code := '';
    for i in 0..7 loop
      code := code || substr(alphabet, 1+(get_byte(bytes,case when i<6 then i else i+3 end) & 31),1);
    end loop;
    token := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
    insert into public.duel_rooms(host,code,token_hash,rules_id)
      values(uid,code,encode(sha256(convert_to(token,'UTF8')),'hex'),rule.id) returning * into room;
    insert into public.duel_rounds(room_id) values(room.id);
    insert into public.duel_signals(room_id,host) values(room.id,uid);
  elsif p_action = 'join' then
    insert into public.duel_join_attempts as j values(uid,received,1)
      on conflict(player_id) do update
      set since=case when j.since < received-interval '1 minute' then received else j.since end,
          count=case when j.since < received-interval '1 minute' then 1 else j.count+1 end
      returning count into attempts;
    if attempts > 12 then return jsonb_build_object('error','Join rate limit'); end if;
    select * into room from public.duel_rooms d where
      (p_data ? 'token' and length(p_data->>'token')=64 and d.token_hash=encode(sha256(convert_to(p_data->>'token','UTF8')),'hex'))
      or (p_data ? 'code' and d.code=upper(trim(p_data->>'code'))) for update;
    if not found or room.expires_at <= received then return jsonb_build_object('error','Room unavailable'); end if;
    if uid <> room.host and room.guest is distinct from uid then
      if room.guest is not null then return jsonb_build_object('error','Room is full'); end if;
      update public.duel_rooms set guest=uid,guest_ping=received where id=room.id returning * into room;
      changed := true;
    end if;
  else
    select * into room from public.duel_rooms where id=p_room and (host=uid or guest=uid) for update;
    if not found then raise exception 'Room unavailable'; end if;
  end if;

  select * into round from public.duel_rounds where room_id=room.id order by created_at desc limit 1;
  select * into rule from public.competition_rules where id=room.rules_id;
  t := clock_timestamp();
  host_side := uid=room.host;
  other_ping := case when host_side then room.guest_ping else room.host_ping end;

  -- Exact retries return the existing receipt, including after finalization.
  if p_action='claim' then
    event_id := (p_data->>'event')::uuid;
    objective := (p_data->>'objective')::integer;
    first_ms := (p_data->>'start')::integer;
    last_ms := (p_data->>'end')::integer;
    if event_id is null or objective is null or first_ms is null or last_ms is null
      or (p_data->>'round')::uuid is distinct from round.id then raise exception 'Invalid claim'; end if;
    select * into claim from public.duel_claims where id=event_id;
    if found then
      if claim.round_id<>round.id or claim.player_id<>uid or claim.objective<>objective
        or claim.start_ms<>first_ms or claim.end_ms<>last_ms then raise exception 'Claim payload changed'; end if;
      result := jsonb_build_object('accepted',claim.points);
    end if;
  end if;

  if p_action in ('snapshot','join','ready','start','claim','finish','rematch') then
    if host_side then
      update public.duel_rooms set host_ping=t where id=room.id returning * into room;
    else
      update public.duel_rooms set guest_ping=t where id=room.id returning * into room;
    end if;
  end if;
  if (room.expires_at <= t and round.state='lobby') or
    (round.state='scheduled' and t > round.end_at+interval '5 seconds' and not (round.host_finish and round.guest_finish)) then
    update public.duel_rounds set state='cancelled' where id=round.id returning * into round;
    changed := true;
  end if;
  if p_action='ready' then
    if round.state <> 'lobby' then raise exception 'Lobby is closed'; end if;
    if host_side then
      update public.duel_rounds set host_ready=coalesce((p_data->>'ready')::boolean,false),host_ready_at=t where id=round.id returning * into round;
    else
      update public.duel_rounds set guest_ready=coalesce((p_data->>'ready')::boolean,false),guest_ready_at=t where id=round.id returning * into round;
    end if;
    changed := true;
  elsif p_action='start' then
    if not host_side or round.state<>'lobby' or room.guest is null or not round.host_ready or not round.guest_ready
      or round.host_ready_at<t-interval '8 seconds' or round.guest_ready_at<t-interval '8 seconds'
      or other_ping<t-interval '6 seconds' then raise exception 'Both players must be calibrated, connected and ready'; end if;
    update public.duel_rounds set state='scheduled', start_at=t+interval '3 seconds',
      end_at=t+interval '3 seconds'+rule.duration_ms*interval '1 millisecond'
      where id=round.id returning * into round;
    changed := true;
  elsif p_action='claim' and result is null then
    if round.state<>'scheduled' or (case when host_side then round.host_finish else round.guest_finish end)
      or t > round.end_at+interval '1.5 seconds' or first_ms<0 or last_ms<first_ms or last_ms>rule.duration_ms then
      raise exception 'Claim outside active round';
    end if;
    if rule.kind='rep' then
      select count(*),coalesce(max(end_ms),0) into count_claims,last_claim from public.duel_claims where round_id=round.id and player_id=uid;
      if objective<>count_claims+1 or count_claims>=rule.max_claims or first_ms<last_claim
        or last_ms-first_ms not between rule.min_cycle_ms and rule.max_cycle_ms then raise exception 'Invalid repetition'; end if;
    else
      select cue_ms,impact_ms into cue,impact from public.challenge_slots where rules_id=rule.id and slot_id=objective;
      if not found or first_ms<cue or last_ms<>impact then raise exception 'Invalid slot'; end if;
    end if;
    expected := round.start_at+last_ms*interval '1 millisecond';
    if t<expected-interval '150 milliseconds' or t>expected+interval '1 second' then raise exception 'Invalid receipt timing'; end if;
    insert into public.duel_claims values(event_id,round.id,uid,objective,first_ms,last_ms,rule.points);
    result := jsonb_build_object('accepted',rule.points);
    changed := true;
  elsif p_action='cancel' then
    if round.state in ('lobby','scheduled') then
      update public.duel_rounds set state='cancelled' where id=round.id returning * into round;
      changed := true;
    end if;
  elsif p_action='finish' and round.state='scheduled' then
    if (p_data->>'round')::uuid is distinct from round.id then raise exception 'Invalid round'; end if;
    if t<round.end_at then raise exception 'Round not ended'; end if;
    select count(*) into count_claims from public.duel_claims where round_id=round.id and player_id=uid;
    if not coalesce((p_data->>'complete')::boolean,false) or count_claims is distinct from (p_data->>'claims')::integer then
      update public.duel_rounds set state='cancelled' where id=round.id returning * into round;
    elsif host_side then
      update public.duel_rounds set host_finish=true where id=round.id returning * into round;
    else
      update public.duel_rounds set guest_finish=true where id=round.id returning * into round;
    end if;
    changed := true;
  elsif p_action='rematch' then
    if not host_side or room.guest is null or round.state not in ('complete','cancelled') or room.expires_at<=t then
      raise exception 'Rematch unavailable';
    end if;
    insert into public.duel_rounds(room_id) values(room.id) returning * into round;
    changed := true;
  elsif p_action not in ('create','join','snapshot','claim','finish') then
    raise exception 'Unknown duel operation';
  end if;
  select coalesce(sum(c.points) filter (where c.player_id=room.host),0),
    coalesce(sum(c.points) filter (where c.player_id=room.guest),0)
    into host_score,guest_score from public.duel_claims c where c.round_id=round.id;
  if round.state='scheduled' and round.host_finish and round.guest_finish then
    update public.duel_rounds set state='complete',
      winner=case when host_score>guest_score then room.host when guest_score>host_score then room.guest else null end
      where id=round.id returning * into round;
    changed := true;
  end if;
  if changed then update public.duel_signals set guest=room.guest, revision=revision+1 where room_id=room.id; end if;
  return coalesce(result,'{}'::jsonb) || jsonb_build_object(
    'room',room.id,'round',round.id,'host',host_side,'rules',room.rules_id,'code',case when host_side then room.code end,
    'token',token,'state',round.state,'expiresAt',room.expires_at,'start',round.start_at,'end',round.end_at,
    'received',received,'sent',clock_timestamp(),'revision',(select revision from public.duel_signals where room_id=room.id),
    'meReady',case when host_side then round.host_ready else round.guest_ready end,
    'otherReady',case when host_side then round.guest_ready else round.host_ready end,
    'me',(select display_name from public.player_profiles where player_id=uid),
    'other',(select display_name from public.player_profiles where player_id=case when host_side then room.guest else room.host end),
    'connected',coalesce(other_ping>=t-interval '6 seconds',false),
    'myScore',case when host_side then host_score else guest_score end,
    'otherScore',case when host_side then guest_score else host_score end,
    'outcome',case when round.state='complete' then case when round.winner is null then 'draw' when round.winner=uid then 'victory' else 'defeat' end end);
end $$;
revoke execute on function public.duel_command(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.duel_command(text,uuid,jsonb) to authenticated;
