-- The physical acceptance gate must pass before enabling this category.
insert into public.competition_rules (id, label, version, kind, duration_ms, max_claims, points)
values ('obstacle-run-v1', 'Obstacle Run · 45 sec', 1, 'slot', 45000, 17, 100);

insert into public.challenge_slots (rules_id, slot_id, cue_ms, impact_ms)
select 'obstacle-run-v1', slot_id, 1500 + 2500 * slot_id, 3000 + 2500 * slot_id
from generate_series(0,16) as slots(slot_id);
