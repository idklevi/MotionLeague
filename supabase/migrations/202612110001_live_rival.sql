-- Invite-only pilot rooms. Media never passes through Supabase.
create table public.live_rival_rooms (
  room_id uuid primary key references public.duel_rooms on delete cascade,
  round_id uuid not null references public.duel_rounds on delete cascade,
  generation integer not null default 0,
  host_until timestamptz,
  guest_until timestamptz,
  offer text,
  answer text
);
create table public.live_rival_blocks (
  blocker uuid references public.player_profiles on delete cascade,
  blocked uuid references public.player_profiles on delete cascade,
  primary key (blocker,blocked),
  check (blocker<>blocked)
);
create table public.live_rival_reports (
  room_id uuid not null references public.duel_rooms on delete cascade,
  reporter uuid not null references public.player_profiles on delete cascade,
  reported uuid not null references public.player_profiles on delete cascade,
  made_at timestamptz not null default clock_timestamp(),
  primary key (room_id,reporter)
);
alter table public.live_rival_rooms enable row level security;
alter table public.live_rival_blocks enable row level security;
alter table public.live_rival_reports enable row level security;
revoke all on public.live_rival_rooms, public.live_rival_blocks, public.live_rival_reports from public, anon, authenticated;

create function public.live_rival_duel(p_action text,p_room uuid default null,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
  member_room public.duel_rooms;
begin
  if uid is null or not exists(select 1 from public.duel_access where player_id=uid) then
    raise exception 'Private validation access required';
  end if;
  if p_action='create' then
    if coalesce(p_data->>'rules','') not in ('fitness-squat-standard-45s-solo-v1','jumping-jacks-v1','obstacle-run-v1','rapid-dodge-v1') then
      raise exception 'Unsupported Live Rival game';
    end if;
    result := public.duel_command('create',null,p_data);
    insert into public.live_rival_rooms(room_id,round_id) values((result->>'room')::uuid,(result->>'round')::uuid);
    return result;
  end if;
  if p_action='join' then
    if coalesce(length(p_data->>'token'),0)<>64 then raise exception 'A private invitation link is required'; end if;
    select d.* into member_room from public.duel_rooms d join public.live_rival_rooms r on r.room_id=d.id
      where d.token_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_data->>'token','UTF8')),'hex');
  else
    select d.* into member_room from public.duel_rooms d join public.live_rival_rooms r on r.room_id=d.id
      where d.id=p_room and uid in (d.host,d.guest);
  end if;
  if not found or exists(select 1 from public.live_rival_blocks b where
      (b.blocker=uid and b.blocked in (member_room.host,member_room.guest)) or
      (b.blocked=uid and b.blocker in (member_room.host,member_room.guest))) then
    raise exception 'Rival room unavailable';
  end if;
  return public.duel_command(p_action,p_room,p_data);
end;
$$;
revoke all on function public.live_rival_duel(text,uuid,jsonb) from public,anon;
grant execute on function public.live_rival_duel(text,uuid,jsonb) to authenticated;

create function public.live_rival_video(p_room uuid,p_action text,p_generation integer default null,p_sdp text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid(); t timestamptz := clock_timestamp();
  room public.duel_rooms; round public.duel_rounds; video public.live_rival_rooms;
  peer uuid; host_side boolean; mutual boolean;
begin
  if uid is null or not exists(select 1 from public.duel_access where player_id=uid) then
    raise exception 'Private validation access required';
  end if;
  select * into room from public.duel_rooms where id=p_room and uid in (host,guest)
    and expires_at>t for update;
  if not found then raise exception 'Rival room unavailable'; end if;
  select * into video from public.live_rival_rooms where room_id=p_room for update;
  if not found then raise exception 'Rival room unavailable'; end if;
  select * into round from public.duel_rounds where room_id=p_room order by created_at desc limit 1;
  host_side := room.host=uid;
  peer := case when host_side then room.guest else room.host end;
  if p_action in ('report','block') then
    if peer is null then raise exception 'No opponent'; end if;
    if p_action='report' then
      insert into public.live_rival_reports(room_id,reporter,reported) values(p_room,uid,peer) on conflict do nothing;
    else
      insert into public.live_rival_blocks(blocker,blocked) values(uid,peer) on conflict do nothing;
    end if;
  end if;
  if exists(select 1 from public.live_rival_blocks b where (b.blocker=uid and b.blocked=peer) or (b.blocker=peer and b.blocked=uid)) then
    if p_action<>'block' then raise exception 'Rival room unavailable'; end if;
  end if;
  if video.round_id<>round.id or round.state not in ('lobby','scheduled')
     or p_action in ('stop','report','block')
     or coalesce(video.host_until<=t,false) or coalesce(video.guest_until<=t,false) then
    if video.host_until is not null or video.guest_until is not null or video.round_id<>round.id then
      update public.live_rival_rooms set round_id=round.id,generation=generation+1,
        host_until=null,guest_until=null,offer=null,answer=null where room_id=p_room returning * into video;
    end if;
  end if;
  if p_action='consent' and peer is not null and round.state in ('lobby','scheduled') then
    update public.live_rival_rooms set host_until=case when host_side then t+interval '7 seconds' else host_until end,
      guest_until=case when host_side then guest_until else t+interval '7 seconds' end
      where room_id=p_room returning * into video;
  end if;
  mutual := coalesce(video.host_until>t and video.guest_until>t,false);
  if p_action in ('offer','answer') then
    if not mutual or p_generation is distinct from video.generation or not coalesce(length(p_sdp) between 20 and 12000,false)
      or (p_action='offer') is distinct from host_side or (p_action='answer' and video.offer is null)
      or not starts_with(p_sdp,'v=0') or p_sdp ~* '(^|[\r\n])m=audio' then
      raise exception 'Video sharing is not authorized';
    end if;
    if p_action='offer' then
      update public.live_rival_rooms set offer=p_sdp where room_id=p_room and offer is null returning * into video;
    else
      update public.live_rival_rooms set answer=p_sdp where room_id=p_room and answer is null returning * into video;
    end if;
    if not found then select * into video from public.live_rival_rooms where room_id=p_room; end if;
  elsif p_action not in ('snapshot','consent','stop','block','report') then raise exception 'Unknown video action';
  end if;
  return jsonb_build_object('generation',video.generation,'mutual',mutual,'host',host_side,
    'ownConsent',case when host_side then video.host_until>t else video.guest_until>t end,
    'offer',case when mutual then video.offer end,'answer',case when mutual then video.answer end);
end;
$$;
revoke all on function public.live_rival_video(uuid,text,integer,text) from public,anon;
grant execute on function public.live_rival_video(uuid,text,integer,text) to authenticated;
