# Active implementation plan — Fitness first

## Product
MotionLeague is a mobile-friendly browser platform where your body is the controller. Home asks “Feeling lazy today?” Yes → Motion Arcade; No → Fitness Arena. Both work solo with no bot; category-specific rankings and personal bests. Local inference, versioned observable movement rules, honest status. First build fitness, then arcade. Six productive hours is an aggressive estimate, not a promise. Exact mechanics and full test requirements in docs/TECHNICAL_SPEC.md §§2–11.

| Priority | Activity / feature | Contract |
|---|---|---|
| P0 | Bodyweight Squats | 45s, 3s countdown, guarded full-cycle FSM, one per qualifying rep |
| P0 | Fitness UI and online competition | Setup/practice, results, persistent scores, live board |
| P0 | Obstacle Run | 45s, 17 fixed slots, 100 per qualifying slot, max 1700, steps and ducks, no mandatory jumps |
| P0 | Shared app / deployment / QA | responsive two branches, public HTTPS, device tests |
| Optional E | Open-Close Jacks | 30s, coordinated arms/legs, separate category; only funded before arcade |
| P1 | Private multiplayer | fitness first then arcade; score race, no exercise attacks |
| P2 | Obstacle Duel | discrete future obstacle attacks after P1 validated |
| Emergency G | Rapid Dodge Solo | 30s, 9 slots, max 900; simplified validated profile only |
| Deferred | Standard/knee push-ups, planks, extra games | research candidates, not launch features. Push-ups only if explicitly reallocated and separately validated. |

## Clock (productive minutes, measured by human)
| Goal | Baseline interval | Output |
|---|---|---|
| 1 | 00:00–01:00 | Camera and fitness feasibility |
| 2 | 01:00–01:50 | Squat challenge |
| 3 | 01:50–02:25 | Design system and complete Fitness UX |
| 4 | 02:25–03:35 | Shared backend integrated into fitness |
| 5 | 03:35–04:20 | Arcade and integration |
| 6 | 04:20–04:40 | HTTPS deployment |
| 7 | 04:40–06:00 | QA and demo freeze |
| 8 | 06:00–08:00 | Optional private multiplayer |
| 9 | 08:00–10:00 | Optional counterplay and testing |

Optional E costs +35 min, insert after 2 only with explicit available time or savings. At ten-hour budget with E, shift goals 3–8 by 35 min; 8 ends 08:35; Goal 9 has 85 min (55 attacks +30 tests), ends 10h. Without E, Goal 9 has 120 min (55 attacks +35 polish +30 tests). Eight-hour baseline has no extra E allocation. Never steal 80min QA reserve. Actual clock wins; freeze before judging. No automatic subsequent goal.

## First hour and acceptance
- 0–10 tooling/secure camera probe; 10–25 actual Mac/OnePlus Lite GPU then CPU fallback; 25–38 calibration, visibility, frame scheduler, diagnostics; 38–50 squat start/depth/return positive/negative cases; 50–60 recovery and if feasible auth/HTTPS and basic step/duck probe ONLY (no arcade build). At 20 min failing worker use simplest working supported path.
- Fitness >=12 unique pose Hz, >=95% required joint coverage, p95 feedback target <=250ms (label measured vs internal proxy), 4/5 valid squats recognized, zero false awards on five negatives and loss/recovery. Compare side/diagonal. Mac and phone individually. No physical path on either = NO-GO. One device = supported device only. Five-case smoke tests do not establish accuracy; full validation from technical spec §11.
- Goal 2: full 45s local game, 160° top, 105° bottom, excursion >=50°, hip lowering >=0.15 L0, 1.5–15s cycle, dwells and freshness as §6. Reject partial/no return, stationary, start bottom, lean, bounce, duplicate, tracking loss. No claim of support/weight bearing or medical form.
- Goal 3: implement design tokens, landing (arcade unavailable until Goal 5), fitness catalog, setup, practice, game HUD, results and replay; test 390px and 1440px, accessible states. Keep only working features. At 02:25 stop polish.
- Goal 4: real anonymous auth, trusted score events/RPC, persisted results and personal bests, live category board cross-client, RLS test, duplicate and unauthorized negative tests. If server fails, local practice remains, no global rank or fake data. No multiplayer yet. At 03:35 proceed with arcade if local fitness is stable; online blocker explicitly recorded.
- Goal 5: verify step/duck >=15 Hz, >=95% coverage, p95 <=200ms target, 4/5 positives and zero false awards on five negatives each; no phantom tracking loss; test both devices. Exact §5 schedule and score rules; no camping. Reuse fitness online stack. At 04:20 simplify if needed; no extra arcade games.
- Goal 6: public HTTPS, correct SPA routing and all versioned assets, no exposed secrets; test real mobile camera. Offline reload only if cached assets verified. At 04:40 move to QA even if unresolved deployment.
- Goal 7: actual build/tests, per-device camera, sustained performance, score/security tests, recovery, network inspection, rehearsed demo, freeze. Technical spec §11 full testing. Explicit experimental casual ranking and limitations; no physical accuracy claim from synthetic tests. If network unavailable, demo local practice with visible offline status. If camera fails, switch tested device or label prior recording; never fake live demo.
- Goal 8: private room, ready, server countdown, confirmed scores and finalization, two real devices; fitness first. Cut after ~75 min of extension if base multiplayer not working. Preserve core.
- Goal 9: safe future-slot reservation/ack/commit, charge 3, cooldown 5s, lead 3s, warning 1.5s, counter 150 vs ordinary 100, failure bonus 50; exact §9. Disable if inconsistent. No attacks in exercise. Preserve P1/P0. Freeze at allotted deadline.

## Fallback and stop decisions
Squat failure: bounded repair, otherwise disable ranked squat. Only explicitly authorized validated jacks may replace squat (scope change, not another designated fallback). If no fitness branch works, proceed to validated Rapid Dodge G. Arcade failure: simplify to Rapid Dodge G if appropriate; if fitness remains working, retain it as a partial release, not completed Scope A. No physical camera path = NO-GO. No network = unranked practice and honest pending status. One device = limit support. No hidden fake functionality. No extra activities unless approved and tested.

## Demo and deliverables
Start with valid/partial squat contrast (fitness-first showcase), then step/duck response, real leaderboard update on a second device; optional actual PvP and attack. Judge need not exercise. 30s: explain both branches and show one physical action. 60s: show negative rep + valid rep + arcade and real saved record (label prior records). 3min: complete a real timed round where possible, show cross-device rank and technical explanation. Report known limitations: local camera, observable qualification not proof, experimental casual rank, no raw landmarks transmitted only if audited. Deliver source and lockfile, setup README, verified URL if working, tests and evidence logs, known limitations, migrations/RLS if implemented, rollback checkpoint. Seven-day roadmap: stabilize, device tests, real exercise validation, playtest/accessibility, security/privacy, multiplayer tests, limited public pilot; don't call any future work completed.
