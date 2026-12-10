-- Push-up Battle uses the existing invite-only duel protocol and stays unranked.
insert into public.competition_rules(id,label,version,kind,duration_ms,max_claims,points,min_cycle_ms,max_cycle_ms,enabled)
values ('pushups-v1','Push-up Battle · 45 sec',1,'rep',45000,120,1,300,45000,false);

-- Change only the existing private game allowlists and the push-up countdown.
-- Abort if the preceding migrations do not provide the expected function bodies.
do $migration$
declare
  previous text;
  revised text;
  schedule_old constant text := $$update public.duel_rounds set state='scheduled', start_at=t+interval '3 seconds',
      end_at=t+interval '3 seconds'+rule.duration_ms*interval '1 millisecond'$$;
  schedule_new constant text := $$update public.duel_rounds set state='scheduled',
      start_at=t+case when rule.id='pushups-v1' then interval '5 seconds' else interval '3 seconds' end,
      end_at=t+case when rule.id='pushups-v1' then interval '5 seconds' else interval '3 seconds' end
        +rule.duration_ms*interval '1 millisecond'$$;
begin
  previous := pg_get_functiondef('public.duel_command(text,uuid,jsonb)'::regprocedure);
  if strpos(previous,schedule_old)=0 or strpos(previous,$$'rapid-dodge-v1','obstacle-duel-v1');$$)=0 then
    raise exception 'Unexpected duel_command definition';
  end if;
  revised := replace(previous,schedule_old,schedule_new);
  execute replace(revised,$$'rapid-dodge-v1','obstacle-duel-v1');$$,$$'rapid-dodge-v1','obstacle-duel-v1','pushups-v1');$$);

  previous := pg_get_functiondef('public.live_rival_duel(text,uuid,jsonb)'::regprocedure);
  revised := replace(previous,$$'obstacle-run-v1','rapid-dodge-v1') then$$,$$'obstacle-run-v1','rapid-dodge-v1','pushups-v1') then$$);
  if previous=revised then raise exception 'Unexpected live_rival_duel definition'; end if;
  execute revised;
end;
$migration$;
