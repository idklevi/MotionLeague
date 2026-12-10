-- Restricted duel-only schedule. Never expose it as a solo ranking category.
insert into public.competition_rules(id,label,version,kind,duration_ms,max_claims,points,enabled)
values ('obstacle-duel-v1','Tactical Obstacle Duel',1,'slot',45000,17,100,false);

insert into public.challenge_slots(rules_id,slot_id,cue_ms,impact_ms)
select 'obstacle-duel-v1',i,1500+2500*i,3000+2500*i from generate_series(0,16) i;

create table public.duel_tactical_course (
  slot integer primary key, lane integer not null check (lane between -1 and 1),
  action text not null check (action in ('step','duck'))
);
insert into public.duel_tactical_course values
  (0,-1,'step'),(1,0,'step'),(2,1,'step'),(3,0,'step'),(4,-1,'step'),(5,0,'step'),
  (6,1,'step'),(7,0,'step'),(8,0,'duck'),(9,-1,'step'),(10,0,'step'),(11,1,'step'),
  (12,0,'step'),(13,0,'duck'),(14,-1,'step'),(15,0,'step'),(16,1,'step');

alter table public.duel_rounds
  add column host_charge integer not null default 0 check (host_charge between 0 and 6),
  add column guest_charge integer not null default 0 check (guest_charge between 0 and 6);

create table public.duel_attacks (
  id uuid primary key, round_id uuid not null references public.duel_rounds(id) on delete cascade,
  sender uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade check (recipient<>sender),
  slot integer not null references public.duel_tactical_course(slot),
  lane integer not null check (lane in (-1,1)),
  impact timestamptz not null,
  committed_at timestamptz,
  state text not null check (state in ('reserved','committed','armed','hit','miss','cancelled'))
);
create unique index duel_attack_one_incoming on public.duel_attacks(round_id,recipient)
  where state in ('reserved','committed','armed');
create unique index duel_attack_one_slot on public.duel_attacks(round_id,recipient,slot)
  where state <> 'cancelled';
alter table public.duel_tactical_course enable row level security;
alter table public.duel_attacks enable row level security;
revoke all on public.duel_tactical_course, public.duel_attacks from public,anon,authenticated;

create or replace function public.duel_command(p_action text, p_room uuid default null, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); received timestamptz := clock_timestamp(); t timestamptz;
  room public.duel_rooms; round public.duel_rounds; rule public.competition_rules; claim public.duel_claims;
  token text; code text; bytes bytea; alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i integer; attempts integer; host_side boolean; changed boolean := false; result jsonb;
  event_id uuid; objective integer; first_ms integer; last_ms integer; points integer;
  count_claims integer; last_claim integer; host_score integer; guest_score integer;
  requested_ready boolean; tactical boolean; target uuid; attack public.duel_attacks; chosen record;
  attack_id uuid; ack_deadline timestamptz; my_charge integer; invalid_delivery boolean := false;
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
      and id in ('fitness-squat-standard-45s-solo-v1','obstacle-run-v1','jumping-jacks-v1','rapid-dodge-v1','obstacle-duel-v1');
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

  tactical := rule.id='obstacle-duel-v1';
  target := case when host_side then room.guest else room.host end;

  -- Client heartbeats drive expiry while live. All transitions run under the room lock.
  if tactical and round.state='scheduled' then
    for attack in select * from public.duel_attacks a where a.round_id=round.id and (
      (a.state='reserved' and t>a.impact-interval '2 seconds') or
      (a.state='committed' and t>a.impact-interval '1.5 seconds') or
      (a.state='armed' and t>a.impact+interval '1 second')
    ) loop
      invalid_delivery := invalid_delivery or attack.state<>'reserved';
      update public.duel_attacks set state='cancelled' where id=attack.id;
      update public.duel_rounds set
        host_charge=least(6,host_charge+case when attack.sender=room.host then 3 else 0 end),
        guest_charge=least(6,guest_charge+case when attack.sender=room.guest then 3 else 0 end)
        where id=round.id returning * into round;
      changed := true;
    end loop;
    if invalid_delivery then
      update public.duel_rounds set state='cancelled' where id=round.id returning * into round;
    end if;
  end if;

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
        or claim.start_ms<>first_ms or claim.end_ms<>last_ms
        or (tactical and (p_data->>'attack')::uuid is distinct from
          (select a.id from public.duel_attacks a where a.round_id=round.id and a.recipient=uid and a.slot=objective and a.state='hit'))
      then raise exception 'Claim payload changed'; end if;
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
  if invalid_delivery and p_action in ('attack','attack_ack','attack_seen','counter_miss','claim','finish') then
    null; -- Retain the cancelled state even when the triggering operation arrives after its deadline.
  elsif p_action in ('attack','attack_ack','attack_seen','counter_miss') then
    if not tactical or (p_data->>'round')::uuid is distinct from round.id then raise exception 'Invalid tactical round'; end if;
    if (p_data - case when p_action='counter_miss' then array['round','attack','observed']
      else array['round','attack'] end) <> '{}'::jsonb then raise exception 'Unexpected attack payload'; end if;
    if p_action='counter_miss' and jsonb_typeof(p_data->'observed') is distinct from 'boolean' then
      raise exception 'Missing counter observation';
    end if;
    attack_id := (p_data->>'attack')::uuid;
    if attack_id is null then raise exception 'Missing attack identifier'; end if;
    select * into attack from public.duel_attacks a where a.id=attack_id;
    if found and (attack.round_id<>round.id or
      (case when p_action='attack' then attack.sender else attack.recipient end)<>uid) then
      raise exception 'Attack unavailable';
    end if;
    if p_action='attack' and attack.id is not null then
      null; -- Exact reservation retry.
    elsif p_action='attack' then
      my_charge := case when host_side then round.host_charge else round.guest_charge end;
      if round.state<>'scheduled' or t<round.start_at or t>=round.end_at or target is null
        or other_ping<t-interval '6 seconds' then raise exception 'Attack round unavailable'; end if;
      if my_charge<3 then raise exception 'Insufficient charge'; end if;
      if exists (select 1 from public.duel_attacks a where a.round_id=round.id and a.sender=uid
        and a.committed_at>t-interval '5 seconds' and a.state<>'cancelled') then raise exception 'Attack cooldown'; end if;
      if exists (select 1 from public.duel_attacks a where a.round_id=round.id and a.recipient=target
        and a.state in ('reserved','committed','armed')) then raise exception 'Opponent already has an incoming attack'; end if;
      select c.slot, -c.lane as lane, round.start_at+s.impact_ms*interval '1 millisecond' as impact into chosen
        from public.duel_tactical_course c
        join public.duel_tactical_course before_slot on before_slot.slot=c.slot-1 and before_slot.lane=0 and before_slot.action='step'
        join public.duel_tactical_course after_slot on after_slot.slot=c.slot+1 and after_slot.lane=0 and after_slot.action='step'
        join public.challenge_slots s on s.rules_id=rule.id and s.slot_id=c.slot
        where c.action='step' and c.lane<>0 and round.start_at+s.impact_ms*interval '1 millisecond'>=t+interval '3 seconds'
          and not exists (select 1 from public.duel_attacks a where a.round_id=round.id and a.recipient=target
            and a.slot=c.slot and a.state<>'cancelled')
        order by c.slot limit 1;
      if not found then raise exception 'No eligible future obstacle'; end if;
      insert into public.duel_attacks(id,round_id,sender,recipient,slot,lane,impact,state)
        values (attack_id,round.id,uid,target,chosen.slot,chosen.lane,chosen.impact,'reserved');
      update public.duel_rounds set host_charge=host_charge-case when host_side then 3 else 0 end,
        guest_charge=guest_charge-case when host_side then 0 else 3 end where id=round.id returning * into round;
      changed := true;
    elsif attack.id is null then raise exception 'Attack unavailable';
    elsif p_action='counter_miss' and attack.state in ('hit','miss','cancelled') and
      (attack.state='hit' or (p_data->>'observed')::boolean is distinct from (attack.state='miss')) then
      raise exception 'Counter resolution changed';
    elsif attack.state in ('hit','miss','cancelled') then
      null; -- An acknowledgement or resolution retry cannot revive a terminal reservation.
    elsif round.state<>'scheduled' then raise exception 'Attack round unavailable';
    elsif p_action='attack_ack' and attack.state='reserved' then
      ack_deadline := attack.impact-interval '2 seconds';
      if t>ack_deadline then raise exception 'Late attack acknowledgement'; end if;
      update public.duel_attacks set state='committed',committed_at=t where id=attack.id;
      changed := true;
    elsif p_action='attack_seen' and attack.state='committed' then
      if t>attack.impact-interval '1.5 seconds' then raise exception 'Late delivery acknowledgement'; end if;
      update public.duel_attacks set state='armed' where id=attack.id;
      changed := true;
    elsif p_action='counter_miss' then
      if attack.state<>'armed' or t<attack.impact or t>attack.impact+interval '1 second' then raise exception 'Invalid counter resolution'; end if;
      if not coalesce((p_data->>'observed')::boolean,false) then
        update public.duel_attacks set state='cancelled' where id=attack.id;
        update public.duel_rounds set state='cancelled',
          host_charge=least(6,host_charge+case when attack.sender=room.host then 3 else 0 end),
          guest_charge=least(6,guest_charge+case when attack.sender=room.guest then 3 else 0 end)
          where id=round.id returning * into round;
      else
        update public.duel_attacks set state='miss' where id=attack.id;
      end if;
      changed := true;
    elsif p_action='attack_seen' and attack.state='reserved' then raise exception 'Attack not committed';
    end if;
  elsif p_action='ready' then
    if round.state <> 'lobby' then raise exception 'Lobby is closed'; end if;
    requested_ready := coalesce((p_data->>'ready')::boolean,false);
    changed := changed or requested_ready is distinct from (case when host_side then round.host_ready else round.guest_ready end);
    if host_side then
      update public.duel_rounds set host_ready=requested_ready,host_ready_at=t where id=round.id returning * into round;
    else
      update public.duel_rounds set guest_ready=requested_ready,guest_ready_at=t where id=round.id returning * into round;
    end if;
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
    points := rule.points;
    if tactical then
      select * into attack from public.duel_attacks a where a.round_id=round.id and a.recipient=uid
        and a.slot=objective and a.state<>'cancelled';
      if found then
        if attack.state<>'armed' or (p_data->>'attack')::uuid is distinct from attack.id then
          raise exception 'Unconfirmed replacement';
        end if;
        points := 150;
        update public.duel_attacks set state='hit' where id=attack.id;
      else
        if p_data ? 'attack' then raise exception 'Unexpected replacement'; end if;
        update public.duel_rounds set host_charge=least(6,host_charge+case when host_side then 1 else 0 end),
          guest_charge=least(6,guest_charge+case when host_side then 0 else 1 end)
          where id=round.id returning * into round;
      end if;
    end if;
    insert into public.duel_claims values(event_id,round.id,uid,objective,first_ms,last_ms,points);
    result := jsonb_build_object('accepted',points);
    changed := true;
  elsif p_action='cancel' then
    if p_data ? 'round' and (p_data->>'round')::uuid is distinct from round.id then raise exception 'Invalid round'; end if;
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
  if tactical and round.state='cancelled' then
    for attack in select * from public.duel_attacks a where a.round_id=round.id and a.state in ('reserved','committed','armed') loop
      update public.duel_attacks set state='cancelled' where id=attack.id;
      update public.duel_rounds set
        host_charge=least(6,host_charge+case when attack.sender=room.host then 3 else 0 end),
        guest_charge=least(6,guest_charge+case when attack.sender=room.guest then 3 else 0 end)
        where id=round.id returning * into round;
      changed := true;
    end loop;
  end if;
  select coalesce(sum(c.points) filter (where c.player_id=room.host),0),
    coalesce(sum(c.points) filter (where c.player_id=room.guest),0)
    into host_score,guest_score from public.duel_claims c where c.round_id=round.id;
  if tactical then
    host_score := host_score + 50*(select count(*) from public.duel_attacks a where a.round_id=round.id and a.sender=room.host and a.state='miss');
    guest_score := guest_score + 50*(select count(*) from public.duel_attacks a where a.round_id=round.id and a.sender=room.guest and a.state='miss');
  end if;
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
    'charge',case when host_side then round.host_charge else round.guest_charge end,
    'cooldownUntil',(select max(a.committed_at)+interval '5 seconds' from public.duel_attacks a
      where a.round_id=round.id and a.sender=uid and a.state<>'cancelled'),
    'attacks',coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'incoming',a.recipient=uid,'slot',a.slot,'lane',a.lane,'state',a.state,'impact',a.impact) order by a.impact,a.id)
      from public.duel_attacks a where a.round_id=round.id),'[]'::jsonb),
    'myScore',case when host_side then host_score else guest_score end,
    'otherScore',case when host_side then guest_score else host_score end,
    'outcome',case when round.state='complete' then case when round.winner is null then 'draw' when round.winner=uid then 'victory' else 'defeat' end end);
end $$;
