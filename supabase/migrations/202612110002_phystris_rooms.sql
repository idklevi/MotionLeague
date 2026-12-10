-- Restricted, unranked PhysTris pilot. Snapshots are player reports, never ranking evidence.
create table public.phystris_rooms (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.player_profiles on delete cascade,
  guest uuid references public.player_profiles on delete cascade,
  code text not null unique,
  token text not null unique,
  seed integer not null default (1 + floor(random()*2147483645))::integer,
  round integer not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp()+interval '30 minutes',
  starts_at timestamptz,
  done boolean not null default false,
  cancelled boolean not null default false,
  host_ready boolean not null default false,
  guest_ready boolean not null default false,
  host_seen timestamptz not null default clock_timestamp(),
  guest_seen timestamptz,
  host_update timestamptz,
  guest_update timestamptz,
  host_board jsonb,
  guest_board jsonb,
  host_score integer not null default 0,
  guest_score integer not null default 0,
  host_lines integer not null default 0,
  guest_lines integer not null default 0,
  winner uuid
);
alter table public.phystris_rooms enable row level security;
revoke all on public.phystris_rooms from public,anon,authenticated;

create function public.phystris_room(p_action text,p_room uuid default null,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid(); t timestamptz:=clock_timestamp(); r public.phystris_rooms;
  mine boolean; score integer; lines integer; board jsonb;
begin
  if who is null or not exists(select 1 from public.duel_access where player_id=who) then
    raise exception 'Private validation access required';
  end if;
  if p_action='create' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(who::text,87));
    delete from public.phystris_rooms where expires_at < t-interval '1 day';
    if (select count(*) from public.phystris_rooms where host=who and created_at>t-interval '30 minutes')>=6 then
      raise exception 'Room creation limit';
    end if;
    insert into public.phystris_rooms(host,code,token) values (who,
      upper(substr(pg_catalog.replace(gen_random_uuid()::text,'-',''),1,8)),
      pg_catalog.replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','')) returning * into r;
  elsif p_action='join' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(who::text,88));
    insert into public.duel_join_attempts as j values(who,t,1)
      on conflict(player_id) do update
      set since=case when j.since < t-interval '1 minute' then t else j.since end,
          count=case when j.since < t-interval '1 minute' then 1 else j.count+1 end;
    if (select count from public.duel_join_attempts where player_id=who)>12 then
      return jsonb_build_object('error','Join rate limit');
    end if;
    select * into r from public.phystris_rooms where expires_at>t and not cancelled and
      ((length(p_data->>'token')=64 and token=p_data->>'token') or (length(p_data->>'code')=8 and code=upper(p_data->>'code'))) for update;
    if not found or (r.guest is not null and who not in (r.host,r.guest)) then raise exception 'Room unavailable'; end if;
    if who<>r.host and r.guest is null then
      update public.phystris_rooms set guest=who,guest_seen=t where id=r.id returning * into r;
    end if;
  else
    select * into r from public.phystris_rooms where id=p_room and who in (host,guest) and expires_at>t for update;
    if not found then raise exception 'Room unavailable'; end if;
  end if;
  mine:=who=r.host;
  if p_action in ('ready','start','update','rematch','leave') and
      (p_data->>'round') is distinct from r.round::text then raise exception 'Stale round'; end if;

  if p_action='ready' and not r.done and r.starts_at is null then
    update public.phystris_rooms set host_ready=host_ready or mine,guest_ready=guest_ready or not mine
      where id=r.id returning * into r;
  elsif p_action='start' then
    if not mine or not r.host_ready or not r.guest_ready or r.starts_at is not null or r.done
       or r.guest_seen<t-interval '8 seconds' then raise exception 'Both players must be ready'; end if;
    update public.phystris_rooms set starts_at=t+interval '3 seconds' where id=r.id returning * into r;
  elsif p_action='update' and not r.done then
    if r.starts_at is null or t<r.starts_at then raise exception 'Match not active'; end if;
    score:=(p_data->>'score')::integer;lines:=(p_data->>'lines')::integer;board:=p_data->'board';
    if not coalesce(score between (case when mine then r.host_score else r.guest_score end) and 2000000
        and lines between (case when mine then r.host_lines else r.guest_lines end) and 512
        and jsonb_typeof(board)='string' and (board #>> '{}') ~ '^[0-8]{200}$'
        and jsonb_typeof(p_data->'lost')='boolean',false) then raise exception 'Invalid board snapshot'; end if;
    if coalesce(case when mine then r.host_update else r.guest_update end,'-infinity') < t-interval '160 milliseconds' then
      update public.phystris_rooms set
        host_board=case when mine then board else host_board end,guest_board=case when mine then guest_board else board end,
        host_score=case when mine then score else host_score end,guest_score=case when mine then guest_score else score end,
        host_lines=case when mine then lines else host_lines end,guest_lines=case when mine then guest_lines else lines end,
        host_update=case when mine then t else host_update end,guest_update=case when mine then guest_update else t end,
        done=(p_data->>'lost')::boolean,
        winner=case when (p_data->>'lost')::boolean then (case when mine then guest else host end) end
        where id=r.id returning * into r;
    end if;
  elsif p_action='rematch' then
    if not mine or not r.done or r.cancelled then raise exception 'Rematch unavailable'; end if;
    update public.phystris_rooms set round=round+1,seed=(1+floor(random()*2147483645))::integer,
      starts_at=null,done=false,host_ready=false,guest_ready=false,host_update=null,guest_update=null,
      host_score=0,guest_score=0,host_lines=0,guest_lines=0,host_board=null,guest_board=null,winner=null
      where id=r.id returning * into r;
  elsif p_action='leave' and not r.done then
    update public.phystris_rooms set cancelled=true,done=true,winner=null where id=r.id returning * into r;
  elsif p_action not in ('create','join','snapshot','update','ready','leave') then raise exception 'Unknown room action';
  end if;

  if not r.done and r.starts_at is not null then
    if (mine and r.guest_seen<t-interval '12 seconds') or (not mine and r.host_seen<t-interval '12 seconds') then
      update public.phystris_rooms set done=true,cancelled=true,winner=null where id=r.id returning * into r;
    elsif t>=r.starts_at+interval '120 seconds' then
      update public.phystris_rooms set done=true,winner=case when host_score>guest_score then host when guest_score>host_score then guest end
        where id=r.id returning * into r;
    end if;
  end if;
  update public.phystris_rooms set host_seen=case when mine then t else host_seen end,
    guest_seen=case when mine then guest_seen else t end where id=r.id returning * into r;
  return jsonb_build_object('id',r.id,'code',r.code,'token',case when mine then r.token end,'host',mine,
    'seed',r.seed,'round',r.round,'start',r.starts_at,'server',t,'done',r.done,'cancelled',r.cancelled,
    'other',r.guest is not null,'ready',case when mine then r.host_ready else r.guest_ready end,
    'otherReady',case when mine then r.guest_ready else r.host_ready end,
    'otherScore',case when mine then r.guest_score else r.host_score end,
    'myScore',case when mine then r.host_score else r.guest_score end,
    'otherLines',case when mine then r.guest_lines else r.host_lines end,
    'board',case when mine then r.guest_board else r.host_board end,
    'outcome',case when not r.done or r.cancelled then null when r.winner is null then 'Draw'
      when r.winner=who then 'Victory' else 'Defeat' end);
end;
$$;
revoke all on function public.phystris_room(text,uuid,jsonb) from public,anon;
grant execute on function public.phystris_room(text,uuid,jsonb) to authenticated;
