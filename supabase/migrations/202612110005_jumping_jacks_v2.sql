-- Keep v1 scores and timing unchanged. The full-body detector has its own rule IDs.
insert into public.competition_rules
 (id,label,version,kind,duration_ms,max_claims,points,min_cycle_ms,max_cycle_ms,enabled,casual_game,casual_limit,casual_step)
values
 ('jumping-jacks-v2','Jumping Jacks · 30 sec · Full-body',2,'rep',30000,100,1,100,10000,false,null,null,null),
 ('casual-jacks-motion-v2','30 sec · Full-body motion (v2)',2,'rep',30000,100,1,100,10000,false,'jacks',100,1);
update public.competition_rules set label='30 sec · Legacy motion (v1)' where id='casual-jacks-motion-v1';

-- Existing v1 clients can finish old rooms. Do not seat incompatible clients
-- together or allow a stale client to submit claims in a new rule room.
do $migration$
declare
  previous text;
  revised text;
  seat_guard constant text := 'if uid <> room.host and room.guest is distinct from uid then';
  rules_guard constant text := 'tactical := rule.id=''obstacle-duel-v1'';';
  version_check constant text := $check$
    if (room.rules_id='jumping-jacks-v2' and p_data->>'jackRulesVersion' is distinct from '2')
       or (room.rules_id='jumping-jacks-v1' and p_data->>'jackRulesVersion' = '2') then
      raise exception 'Jumping Jacks version mismatch. Start a room with the same release.';
    end if;
  $check$;
begin
  previous := pg_get_functiondef('public.duel_command(text,uuid,jsonb)'::regprocedure);
  if strpos(previous,seat_guard)=0 or strpos(previous,rules_guard)=0 or
     strpos(previous,$$'jumping-jacks-v1','rapid-dodge-v1'$$)=0 then
    raise exception 'Unexpected duel_command definition';
  end if;
  revised := replace(previous,$$'jumping-jacks-v1','rapid-dodge-v1'$$,$$'jumping-jacks-v1','jumping-jacks-v2','rapid-dodge-v1'$$);
  execute replace(replace(revised,seat_guard,version_check||seat_guard),rules_guard,version_check||rules_guard);

  previous := pg_get_functiondef('public.live_rival_duel(text,uuid,jsonb)'::regprocedure);
  revised := replace(previous,$$'jumping-jacks-v1','obstacle-run-v1'$$,$$'jumping-jacks-v1','jumping-jacks-v2','obstacle-run-v1'$$);
  if revised=previous then raise exception 'Unexpected live_rival_duel definition'; end if;
  execute revised;
end;
$migration$;
