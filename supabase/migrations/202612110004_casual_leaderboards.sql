-- Casual results reuse competition sessions, results and player identities.
-- A casual rule cannot be enabled in the verified scoring protocol.
alter table public.competition_rules
  add column casual_game text,
  add column casual_limit integer,
  add column casual_step integer,
  add constraint competition_casual_rule check (
    (casual_game is null and casual_limit is null and casual_step is null)
    or (casual_game is not null and casual_limit is not null and casual_step is not null
        and casual_limit > 0 and casual_step > 0 and not enabled)
  );

insert into public.competition_rules
 (id,label,version,kind,duration_ms,max_claims,points,casual_game,casual_limit,casual_step)
values
 ('casual-squats-motion-v1','45 sec · Motion',1,'rep',45000,30,1,'squats',30,1),
 ('casual-jacks-motion-v1','30 sec · Motion',1,'rep',30000,37,1,'jacks',37,1),
 ('casual-pushups-motion-v1','45 sec · Motion',1,'rep',45000,120,1,'pushups',120,1),
 ('casual-rapid-motion-v1','30 sec · Motion',1,'slot',30000,9,100,'rapid-dodge',900,100),
 ('casual-runner-lightweight-v1','Timed course · Motion',1,'slot',45000,17,100,'obstacles',1700,100);

insert into public.competition_rules
 (id,label,version,kind,duration_ms,max_claims,points,casual_game,casual_limit,casual_step)
select 'casual-runner-' || mode || '-' || input || '-v1',
  initcap(mode) || ' · ' || initcap(replace(input,'-',' ')),
  1,'slot',1000,1,1,'obstacles',2000000,1
from unnest(array['standard','upgraded','revived','revived-upgraded']) mode
cross join unnest(array['motion','low-impact','keyboard','touch']) input;

insert into public.competition_rules
 (id,label,version,kind,duration_ms,max_claims,points,casual_game,casual_limit,casual_step)
select 'casual-phystris-' || mode || '-' || input || '-v1',
  initcap(mode) || ' · ' || initcap(input),1,'slot',1000,1,1,'phystris',2000000,1
from unnest(array['classic','chill','workout','sprint','survival','daily']) mode
cross join unnest(array['motion','keyboard','touch']) input;

create policy casual_rules on public.competition_rules for select to anon, authenticated using (casual_game is not null);
create index competition_casual_time on public.competition_results(rules_id, completed_at desc, player_id)
  include (score) where state = 'confirmed';

alter table public.player_profiles add column casual_opt_in boolean not null default false;
alter table public.competition_results add column distance integer, add column coins integer, add column casual_record boolean;

create function public.join_casual(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.set_player_name(p_name);
  update public.player_profiles set casual_opt_in = true where player_id = auth.uid();
end $$;

create function public.start_casual(p_rules text, p_request uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t timestamptz := clock_timestamp(); r public.competition_rules; prior public.competition_sessions;
begin
  perform 1 from public.player_profiles where player_id = uid and casual_opt_in for update;
  if not found then raise exception 'participating profile required'; end if;
  select * into r from public.competition_rules where id = p_rules and casual_game is not null;
  if not found or p_request is null then raise exception 'unknown casual rules or request'; end if;
  select * into prior from public.competition_sessions where player_id = uid and request_id = p_request;
  if found then
    if prior.rules_id <> p_rules then raise exception 'request already used'; end if;
    return prior.id;
  end if;
  if (select count(*) from public.competition_sessions where player_id = uid and created_at > t - interval '1 minute') >= 12 then
    raise exception 'too many recent starts';
  end if;
  update public.competition_sessions s set state = 'expired'
    where s.player_id = uid and s.state = 'active'
      and (s.deadline_at < t or exists (select 1 from public.competition_rules c where c.id = s.rules_id and c.casual_game is not null));
  insert into public.competition_sessions(player_id,request_id,rules_id,created_at,start_at,end_at,deadline_at)
    values(uid,p_request,p_rules,t,t,t + r.duration_ms * interval '1 millisecond',
      t + case when r.duration_ms = 1000 then interval '2 hours' else interval '3 minutes' end)
    returning id into prior.id;
  return prior.id;
end $$;

create function public.casual_board(p_rules text, p_period text, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz;
begin
  if p_period = 'all' then since := '-infinity';
  elsif p_period = 'daily' then since := date_trunc('day', now(), 'UTC');
  elsif p_period = 'weekly' then since := date_trunc('week', now(), 'UTC');
  else raise exception 'invalid period'; end if;
  if p_offset is null or p_offset not between 0 and 100000 then raise exception 'invalid offset'; end if;
  if not exists (select 1 from public.competition_rules where id = p_rules and casual_game is not null) then
    raise exception 'unknown casual category';
  end if;
  return (
    with bests as (
      select r.player_id, max(r.score) as score
      from public.competition_results r
      where r.rules_id = p_rules and r.state = 'confirmed' and r.casual_record is not null and r.completed_at >= since
      group by r.player_id
    ), ranked as (
      select player_id, score, rank() over (order by score desc) as position from bests
    ), page as (
      select ranked.position, ranked.score, p.display_name, p.public_id
      from ranked join public.player_profiles p using (player_id)
      order by ranked.position, p.public_id limit 20 offset p_offset
    )
    select jsonb_build_object(
      'rows',coalesce((select jsonb_agg(to_jsonb(page) order by position, public_id) from page),'[]'::jsonb),
      'total',(select count(*) from ranked),
      'own',(select jsonb_build_object('position',position,'score',score) from ranked where player_id = auth.uid())
    )
  );
end $$;

create function public.finish_casual(p_session uuid, p_score integer, p_elapsed integer,
  p_distance integer default null, p_coins integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t timestamptz := clock_timestamp(); s public.competition_sessions;
  r public.competition_rules; saved public.competition_results; previous integer; record_set boolean;
begin
  perform 1 from public.player_profiles where player_id = uid and casual_opt_in for update;
  if not found then raise exception 'participating profile required'; end if;
  select * into s from public.competition_sessions where id = p_session and player_id = uid for update;
  if not found then raise exception 'unknown owned session'; end if;
  select * into r from public.competition_rules where id = s.rules_id and casual_game is not null;
  if not found then raise exception 'casual session required'; end if;
  select * into saved from public.competition_results where session_id = s.id;
  if found then
    if saved.casual_record is null or saved.score is distinct from p_score
       or saved.distance is distinct from p_distance or saved.coins is distinct from p_coins
    then raise exception 'score already submitted'; end if;
    record_set := saved.casual_record;
  else
    if s.state <> 'active' or t < s.end_at or t > s.deadline_at
       or p_elapsed is null or p_elapsed < r.duration_ms or p_elapsed > 7200000
       or p_elapsed > extract(epoch from (t - s.start_at))*1000 + 2000
       or p_score is null or p_score not between 1 and r.casual_limit or p_score % r.casual_step <> 0
       or (r.duration_ms = 1000 and p_score > 2000 + p_elapsed * 10)
       or (r.id like 'casual-runner-%' and r.duration_ms = 1000 and
         (p_distance is null or p_distance not between 0 and p_elapsed or p_coins is null or p_coins not between 0 and 20000))
       or ((r.casual_game <> 'obstacles' or r.duration_ms <> 1000) and (p_distance is not null or p_coins is not null))
    then raise exception 'invalid casual result'; end if;
    select coalesce(max(score),0) into previous from public.competition_results
      where player_id = uid and rules_id = s.rules_id and state = 'confirmed';
    update public.competition_sessions set state = 'confirmed' where id = s.id;
    record_set := p_score > previous;
    insert into public.competition_results(session_id,player_id,rules_id,score,state,completed_at,distance,coins,casual_record)
      values (s.id,uid,s.rules_id,p_score,'confirmed',t,p_distance,p_coins,record_set) returning * into saved;
  end if;
  return jsonb_build_object('record',record_set,'own',public.casual_board(s.rules_id,'all')->'own');
end $$;

revoke all on function public.start_casual(text,uuid), public.finish_casual(uuid,integer,integer,integer,integer),
 public.casual_board(text,text,integer) from public,anon,authenticated;
grant execute on function public.start_casual(text,uuid), public.finish_casual(uuid,integer,integer,integer,integer) to authenticated;
grant execute on function public.casual_board(text,text,integer) to anon,authenticated;

revoke all on function public.join_casual(text) from public,anon,authenticated;
grant execute on function public.join_casual(text) to authenticated;

create table public.competition_match_results (
  match_key text not null,
  player_id uuid not null references public.player_profiles on delete cascade,
  format text not null,
  rules_id text not null,
  outcome text not null check (outcome in ('win','loss','draw')),
  score integer not null check (score >= 0),
  completed_at timestamptz not null default clock_timestamp(),
  primary key (match_key,player_id)
);
alter table public.competition_match_results enable row level security;
revoke all on public.competition_match_results from public,anon,authenticated;
create index competition_match_personal on public.competition_match_results(player_id,format,rules_id,completed_at desc);

create function public.capture_duel_stats() returns trigger
language plpgsql security definer set search_path = '' as $$
declare room public.duel_rooms; format text;
begin
  select * into room from public.duel_rooms where id = new.room_id;
  format := case when room.rules_id = 'obstacle-duel-v1' then 'Tactical Duel'
    when exists(select 1 from public.live_rival_rooms v where v.room_id = room.id) then 'Live Rival'
    else 'Standard Duel' end;
  insert into public.competition_match_results(match_key,player_id,format,rules_id,outcome,score)
    select 'duel:'||new.id, player, format, room.rules_id,
      case when new.winner is null then 'draw' when new.winner = player then 'win' else 'loss' end,
      (select coalesce(sum(points),0) from public.duel_claims where round_id = new.id and player_id = player)
      + (select 50*count(*) from public.duel_attacks where round_id = new.id and sender = player and state = 'miss')
    from unnest(array[room.host,room.guest]) player where player is not null
  on conflict do nothing;
  return null;
end $$;
create trigger competition_capture_duel after update of state on public.duel_rounds
for each row when (old.state <> 'complete' and new.state = 'complete' and new.host_finish and new.guest_finish)
execute function public.capture_duel_stats();

create function public.my_match_stats()
returns table(format text,rules_id text,played bigint,wins bigint,losses bigint,draws bigint,
  best integer,streak bigint)
language sql stable security definer set search_path = '' as $$
  with recent as (
    select m.*, count(*) filter (where outcome <> 'win') over
      (partition by m.format,m.rules_id order by completed_at desc,match_key rows unbounded preceding) as breaks
    from public.competition_match_results m where player_id = auth.uid()
  )
  select r.format,r.rules_id,count(*),count(*) filter(where outcome='win'),
    count(*) filter(where outcome='loss'),count(*) filter(where outcome='draw'),max(score),
    count(*) filter(where breaks=0 and outcome='win')
  from recent r group by r.format,r.rules_id;
$$;
revoke all on function public.capture_duel_stats(),public.my_match_stats() from public,anon,authenticated;
grant execute on function public.my_match_stats() to authenticated;

create function public.capture_phystris_stats() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.competition_match_results(match_key,player_id,format,rules_id,outcome,score)
    select 'phystris:'||new.id||':'||new.round, player, 'PhysTris Duel', 'phystris-duel-v1',
      case when new.winner is null then 'draw' when new.winner = player then 'win' else 'loss' end, score
    from (values (new.host,new.host_score),(new.guest,new.guest_score)) seats(player,score)
    where player is not null
  on conflict do nothing;
  return null;
end $$;
create trigger competition_capture_phystris after update of done on public.phystris_rooms
for each row when (not old.done and new.done and not new.cancelled and new.starts_at is not null
  and new.host_update is not null and new.guest_update is not null)
execute function public.capture_phystris_stats();
revoke all on function public.capture_phystris_stats() from public,anon,authenticated;
