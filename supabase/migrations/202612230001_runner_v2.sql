-- Obstacle Run rule version 2: seeded pattern courses with a separate difficulty for each input.
-- v1 scores were set on a much sparser course, so they stay on their own boards and are never compared with v2.
insert into public.competition_rules
 (id,label,version,kind,duration_ms,max_claims,points,casual_game,casual_limit,casual_step)
select 'casual-runner-standard-' || input || '-v2',
  'Standard · ' || initcap(replace(input,'-',' ')) || ' (v2 course)',
  2,'slot',1000,1,1,'obstacles',2000000,1
from unnest(array['motion','low-impact','keyboard','touch']) input;

update public.competition_rules set label = label || ' (v1 course)'
where id like 'casual-runner-%-v1' and id <> 'casual-runner-lightweight-v1';
