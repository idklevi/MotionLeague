# Implementation status

Current goal: none | Goal 8 automated acceptance PASS; physical acceptance pending | Goal 7 stopped as PARTIAL | Scope: proposed A | Productive elapsed: awaiting operator clock | Specification checkpoint: b8e0f96

| Goal | Status | Evidence | Checkpoint |
|---|---|---|---|
| 1 | PARTIAL — stopped by operator; remaining physical validation deferred to Goal 2 | Build and 8 synthetic tests passed; preliminary Mac Chrome GPU observation | a05db5d |
| 2 | PARTIAL overall; automated acceptance PASS | Build, 18 automated tests and headless Chrome smoke passed; physical acceptance deferred to Goal 7 | Goal 2 automated acceptance commit |
| 3 | PASS for implementation and automated UI acceptance | Build, 18 regression tests and headless Chrome responsive checks passed | Goal 3 design commit |
| 4 | PASS on isolated local Supabase | Auth, database/RLS, persistence, duplicate submission, cross-client Realtime and browser checks passed | Goal 4 competition commit |
| 5 | PASS automated; physical acceptance NOT TESTED | Build, 37 tests, headless Chrome and localhost Supabase slot integration passed | Goal 5 arcade implementation commit |
| 6 | PASS — public HTTPS and hosted integration | Worker HTTPS, production browser smoke, hosted Auth/RLS/scoring/Realtime and fixture cleanup passed | Goal 6 hosted deployment evidence commit |
| 7 | PARTIAL — automated acceptance PASS; physical acceptance pending | Automated regression, visual QA, production browser and database integration | 3978234 |
| 8 | PARTIAL overall; automated acceptance PASS | Two independent Chrome contexts and local Supabase for both private duels; physical acceptance NOT TESTED | Goal 8 private duels commit |
| E, 9 | OPTIONAL / NOT STARTED | — | — |

## Goal 1 acceptance

| Gate | Result | Evidence |
|---|---|---|
| Scaffold and build | PASS | npm run build, TypeScript and Vite 7.3.8 |
| Synthetic squat/geometry | PASS | npm test, 8/8: degenerate angle, valid cycle with no early/duplicate award, partial, lean, stationary, start at bottom, stale and lost recovery |
| Local page and versioned model available | PASS | Vite on 127.0.0.1:5173, curl page and 200 model response; USB reverse installed for CPH2585 |
| Mac Chrome GPU camera startup | PASS (preliminary) | Operator confirmed live camera and GPU inference in Chrome |
| Mac Chrome CPU fallback, retry and release | NOT TESTED | Requires operator |
| OnePlus Chrome GPU and CPU camera, retry and release | NOT TESTED | Requires operator |
| Per-device side and diagonal: ≥12 unique pose Hz, ≥95% required coverage, ≤250 ms p95 response target | NOT TESTED | UI exposes callback-to-result proxy, not physical motion-to-display latency |
| Per-device ≥4/5 qualifying cycles, zero awards on five negatives and on loss/recovery | NOT TESTED | Requires operator |
| Optional auth, public HTTPS, step/duck | NOT TESTED | Deferred from first pass |

### Preliminary live observation — MacBook Chrome

Operator reported GPU at 640 × 480, 29.9 unique pose Hz, 20.2 ms p95 callback-to-result proxy, and 15.8 ms p95 inference. Coverage was 0.0% with the lower body outside the frame. While seated, tracking loss displayed correctly and the practice count remained 0.

Full-body tracking, squat recognition, CPU fallback, tracking recovery, and OnePlus validation remain NOT TESTED. The seated sample does not establish the supported-framing coverage or movement gates.

Goal 1 enabled the unranked camera probe. MediaPipe Tasks Vision 0.10.17, Google Lite float16 v1, GPU first with automatic or manually forced CPU, main-thread latest distinct frame scheduling. SHA-256: 59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a. Model is fetched locally using README steps. License for public redistribution remains to be verified. No deployment URL. Browser network privacy audit remains untested.

The operator conditionally authorized Goal 2 with the existing camera pipeline and checkpoint preserved. Run the deferred physical acceptance checks in GOALS.md once the complete Squat Challenge is available. Record actual results per device and choose a supported fitness path from that evidence.

## Goal 2 acceptance

| Gate | Result | Evidence |
|---|---|---|
| Production build | PASS | npm run build, TypeScript and Vite 7.3.8 |
| Synthetic repetition logic and round clock | PASS | npm test, 12/12 across squat and round suites |
| Local challenge | Implemented | 3-second countdown, 45-second monotonic round, practice and active scores, tracking feedback, stop, unranked results, replay |
| MacBook and OnePlus physical acceptance | NOT TESTED | Combined Goal 1/2 checks in GOALS.md pending operator |
| Supported camera profile and ranked eligibility | NOT TESTED | Requires physical evidence; challenge is local and unranked |

No physical result was inferred from synthetic cases. Productive elapsed time is awaiting the operator clock. Remaining device checks are deferred to Goal 7. Goal 3 has not started.

### Critical Goal 2 blocker — raw pose output unconfirmed

Operator reports no body tracking with the full body in frame. The reported failure blocks exercise acceptance. Previous inference frequency does not establish that the model returned a pose.

Added a separate `/pose-diagnostic.html` entry point. It imports MediaPipe directly, uses VIDEO mode with distinct video frames and monotonic timestamps as in the official web example, and tests GPU and CPU separately without automatic fallback. It draws normalized landmarks and MediaPipe connections on a source-sized canvas mirrored exactly like the video. Raw visibility is displayed without application thresholds. It counts calls, nonempty pose returns, and full 33-point returns separately and reports initialization/inference errors by stage in the page and console.

Verified: npm run build includes both entry pages; npm test passed 12/12; git diff --check passed; headless Chrome rendered the diagnostic entry; HTTP 200 for diagnostic, model and both WASM variants; USB localhost forwarding restored. Live WASM/delegate initialization, positive raw output, skeleton alignment and physical tracking are NOT TESTED in the diagnostic. No acceptance was inferred from asset delivery.

Next: run GPU and CPU with the same full-body framing and share the status, counters, visible alignment and any Console errors. If either returns a skeleton, isolate the difference from the app before using the exercise. If neither works after bounded debugging, compare the official demo on the same device before evaluating MoveNet Lightning as a separately validated profile.

### Goal 2 integration checkpoint — raw GPU confirmed, challenge retest pending

Operator confirmed the diagnostic GPU skeleton tracked body movements accurately with occasional brief jitter. Reported 640 × 480, 33 image and 33 world landmarks, 2707/2708 pose returns, 117.3 reported inference Hz and an 8.2 ms latest step. The old diagnostic used animation callbacks and changes in the video playback clock, which can advance between presented frames. Its reported rate does not establish camera FPS or unique inference.

Both pages now gate inference on presented frame IDs. The fallback uses the video playback quality frame count and subtracts dropped frames. The challenge reports pose Hz, inference Hz, pose-return count, and squat-joint coverage separately. The cause of the original live challenge failure is not yet proven. The integration previously hid model output behind application checks and could discard a calibration attempt when its initial side lost visibility despite a valid alternate side. The challenge now draws raw detections before exercise checks and can switch sides during calibration when the selected side fails and the other meets the existing confidence gate. After calibration the selected side remains locked. On-screen feedback distinguishes a missing pose, an out-of-frame joint, low visibility, calibration motion and framing changes.

Visual skeleton uses a separate timestamp-aware 30 ms EMA and clears on missing poses or stalled input. Scoring retains its independent 55 ms EMA, confidence gates, rep rules and tracking-loss reset. Camera ownership and MediaPipe Lite are preserved. GPU fallback is driven by inference errors rather than downstream overlay or exercise errors.

Build and 15 automated tests passed, including frame ID deduplication, diagnostic reasons and side selection without lowering confidence. Updated live challenge alignment, readiness, pose Hz, coverage, reps, recovery, replay, CPU and OnePlus checks remain NOT TESTED. Goal 2 stays PARTIAL. The later operator confirmation and updated test schedule are recorded below. No Goal 3 work started.

### Goal 2 closeout — automated acceptance PASS, physical acceptance deferred

- Operator confirmed the updated challenge skeleton works and follows their movements. This is a live overlay observation. Delegate, device metrics and scored-movement acceptance were not reported for this observation.
- `npm test` passed 18/18 across three suites. Deterministic landmarks cover calibration, complete and incomplete reps, posture negatives, bounce/duplicate suppression, too-fast and timed-out cycles, repeated/out-of-order/stale observations and tracking recovery. Separate automated checks cover presented frame deduplication and round clock/scoring boundaries.
- `npm run build` passed. `node scripts/squat-browser-smoke.mjs` passed against local Vite in Chrome with camera permission denied. It checks both pages, initial camera opt-in, the disabled start gate before calibration and after denial, Stop resetting the denial state, and uncaught exceptions. Initial DevTools permission descriptor was rejected; the corrected descriptor passed. No camera feed was simulated.
- NOT TESTED until Goal 7: supported-framing pose Hz and coverage by device/view, physical latency, physical valid/invalid rep counts, live recovery, GPU/CPU and stop/replay checks not already observed, and OnePlus physical validation. Preserve local unranked status. Goal 3 is conditionally authorized and has not started.

### Goal 3 — MotionLeague design and Fitness Arena

- Reinspected the supplied reference. Delivered the yellow grid landing, outlined hero with a lime speech bubble, original inline SVG stickers and squat illustration, both branch choices, purple fitness catalogue, shared navigation and availability screens. Arcade and rankings have no playable content or placeholder data.
- Redesigned the squat introduction, camera framing and opt-in, loading and denial states, calibration and practice, dark full viewport HUD with existing live overlay, countdown and timer, tracking feedback, stop, unranked results and replay. Optional sound defaults off. Camera manager, frame scheduling, skeleton filter, squat detector and round/scoring modules were preserved.
- PASS: `npm run build`, `npm test` (18/18), `git diff --check`. Headless Chrome passed keyboard branch navigation and focus, routes and unavailable messages, camera opt-in/denial and reset, disabled start until readiness, reduced motion, 44px controls, no horizontal overflow and no uncaught runtime exceptions. Command: `MOTIONLEAGUE_SCREENSHOTS=<output-directory> node scripts/squat-browser-smoke.mjs`.
- Captured 15 viewport screenshots for home, fitness and squat setup at 1440, 1280, 768, 390 and 320 CSS px, plus a 390px permission denial screenshot. Inspected the requested widths and adjusted mobile sticker clearance, headline, intro and empty preview spacing. Screenshots are in the chat visualization directory under `goal-3`.
- NOT TESTED: live camera-driven gameplay layout, physical tracking and cleanup across actual devices, and audio audibility. These are deferred to the combined Goal 7 session. No public deployment or ranking. Productive wall clock remains operator tracked. Goal 4 has not started.

### Goal 4 — Supabase competition

- Enabled in local stack: anonymous Auth and reusable profiles, versioned solo rules, owner-scoped session and score RPCs, committed results/history, category personal bests, and Realtime refresh of the public ranking projection. Production squat category remains **disabled** in the migration; Fitness Arena plays locally and unranked. No hosted project, secrets in frontend, private matches or Arcade integration. Protocol checks do not verify physical movement.
- Actual local setup: Docker Desktop, Supabase CLI 3.6.0 and PostgreSQL 17. The first CLI config and first migration had startup errors, corrected before applying successfully. Browser SDK uses a public key only. Local connected preview ran on port 5174; original no-backend preview on 5173.
- PASS: `node scripts/test-competition.mjs` with loopback CLI public key. Two independent anonymous clients, browser-style auth storage reuse, public empty/disabled category, invalid profile and unauthenticated mutation denial, ownership isolation, direct-write denial, start replay and active-session limit, invalid kind/timing/rep bounds, duplicate/conflicting claims, early and cross-user finish rejection, concurrent idempotent finalization, Realtime delivery to the second client, result fetch after reload, equal-score ties, non-improving result, cancellation and low-coverage unranked outcome. Fixture accounts and category were removed. No production scores inserted.
- PASS: `npm run build`, `npm test` (18/18), headless Chrome on both configured and unconfigured previews, responsive UI captures in the chat visualization directory under `goal-4`, `git diff --check`.
- NOT TESTED: hosted Supabase deployment, live physical/ranked exercise, and Realtime between physical devices. The Realtime integration used two actual authenticated SDK clients against localhost. Goal 7 retains physical validation. Goal 5 has not started. Local hosted release configuration is deferred to deployment.

### Goal 5 — Motion Arcade Obstacle Run

- Delivered unranked camera-only arcade play: stable front calibration, both-side visibility, step and duck practice, 3-second countdown, 45-second run, exact 17 scheduled impacts, advance cues, 100 points per slot and maximum 1700. Steps require a new adjacent-lane entry with hip and foot displacement; ducks require an upright origin and a maintained lowering with knee flexion. Misses, stale observations, invalid tracking and prepositioning cannot award points. Original art, Canvas 2D animation, tracking preview, sound off by default, score feedback, Stop, replay and local personal best are included.
- Preserved existing MediaPipe, frame scheduler, preview smoothing, Fitness Arena detector/scoring and competition client. Added a distinct disabled `obstacle-run-v1` slot category. Arcade results use shared Auth, score receipt and leaderboard services if the category is enabled after validation. No production rankings, multiplayer, counterplay, extra game or fallback enabled.
- PASS: `npm run build`, `npm test` (37/37), `git diff --check`. Synthetic coverage includes all 17 successes and max score at three render cadences, lane boundaries, misses, stationary/hand/lean rejection, expired/stale/invalid-at-impact samples, no direct skips or prepositioning, duck negatives and camera release/stale callback cleanup. Fitness regressions passed.
- PASS: `node scripts/test-competition.mjs` on loopback Supabase with the test public key. Applied migration locally using Supabase CLI 3.6.0, verified all 17 SQL timings and the disabled production arcade category, then exercised actual slot award, exact retry, duplicate rejection and a separate test leaderboard. Existing fitness Auth, RLS, idempotency, persistence and Realtime regressions passed. Isolated fixtures were removed.
- PASS: `MOTIONLEAGUE_ARCADE_FIXTURE=1 MOTIONLEAGUE_SCREENSHOTS=<output-directory> node scripts/squat-browser-smoke.mjs`. Actual headless browser verified both branches, permission denial, readiness gating, responsive layout and reduced motion. Browser-only synthetic landmarks separately exercised the arcade countdown, cue, +100, stop, replay and Escape cleanup. Captured and inspected desktop and mobile screens in the chat visualization directory under `goal-5`, including labelled synthetic stage captures. Corrected hero contrast and preview sizing after inspection. The full 45-second browser fixture also passed normal expiry, result display and local personal best persistence with `MOTIONLEAGUE_FULL_ARCADE=1`.
- NOT TESTED until Goal 7: physical MacBook and OnePlus front-facing setup, actual foot and duck response, perception latency, ≥15 unique pose Hz, ≥95% required coverage and ≥4/5 valid step/duck outcomes with zero false awards on five negatives each, tracking loss/recovery, long-run/device camera and audio checks. Arcade remains unranked. No Goal 6 work started.

### Goal 6 — deployment preparation and local HTTPS verification

- Supabase CLI 3.6.0 `projects list` returned “Access token not provided.” Wrangler 4.173.0 `whoami` reported unauthenticated. No hosted Supabase project linked, migrations applied to a hosted project, or hosted Auth/Realtime/RLS verified. A free temporary Cloudflare account was provisioned but the asset upload failed with API error 10304: 5,777,746-byte Lite model exceeds that temporary account's 5,242,880-byte file limit. No Worker deployment succeeded and there is **no public deployment URL**. Account credentials and temporary claim token were excluded from source and reporting.
- PASS provenance: downloaded Google's original model card from the model repository linked by Google, matched its published SHA-256, and extracted its Apache License 2.0 declaration. The model matches its published SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`. The pinned SDK declares Apache-2.0. Release includes the Apache license and third-party notices.
- PASS local offline release: `npm run build:release -- --offline-preview`, `npm test` (37/37), `git diff --check`. Explicit release allowlist excludes the private JPEG, archive, diagnostics page, synthetic controls, source maps and local credentials. Build rejects non-hosted backend settings and non-public keys in production. WASM is version-pinned and all standard release files are below 25 MiB. The bundle produced a Vite chunk size warning; build succeeded.
- PASS local Wrangler HTTPS at `https://127.0.0.1:8787` using a local dev certificate: app and direct SPA path served, expected CSP and camera-only permission policy, model binary and WASM MIME types and immutable cache headers. Chrome checked navigation and responsive views, denied-camera fallback, and CPU initialization under the actual CSP using a test-only empty MediaStream (zero tracks). Observed only same-origin GETs in that offline flow. This does not validate physical capture, hosted requests or data transmission during real camera use.
- NOT TESTED: actual public HTTPS and production mobile camera, hosted migrations and anonymous Auth/persistence/RLS/Realtime, remote quotas, and live camera network audit. Both ranking rules remain disabled. Physical work remains in Goal 7. See docs/DEPLOYMENT.md for the authenticated release and rollback steps. Next action: authorize Supabase CLI and Wrangler in the intended free accounts. Goal 7 has not started.

### Goal 6 — authenticated hosted release

- Public URL: https://motionleague.motionleague.workers.dev. Wrangler 4.173.0 dry-run and deploy passed after provider login. Worker version `936da193-3ba7-4455-bba6-11ed1531ac12` serves 100% of traffic. The first TLS handshake failed during workers.dev provisioning; subsequent requests returned HTTP/2 200 and Chrome verified the public app without bypassing certificate checks. No paid add-ons or upgrades were requested.
- Hosted Supabase project `htmrjajuuucilfnhshkb`, healthy in Mumbai (`ap-south-1)), new default Free organization. Applied migrations `202612100001` and `202612100002`. Verified the anonymous Auth flag and set the public Worker as Auth site URL. The leaderboard projection is in `supabase_realtime`. Only the project HTTPS URL and public key enter the bundle.
- PASS: `npm run build:release`, production asset allowlist and 37/37 regression tests. Remote HTML matched the release, direct SPA navigation returned 200, model SHA-256 matched Google, both WASM responses had `application/wasm`, model had `application/octet-stream`, and versioned assets had immutable caching. Camera-only permission policy and exact Supabase HTTPS/WSS CSP served remotely.
- PASS: production Chrome smoke for both arenas, rankings, permission refusal, responsive views and CPU model/WASM boot under the production CSP with zero camera tracks. The request audit saw only asset and read-only API requests to the expected origins, with no request bodies. This does not measure network behavior during live camera use. Screenshots are under `goal-6-public` in the chat visualization directory.
- PASS: `node scripts/test-hosted-supabase.mjs` verified anonymous sign-in, reload persistence, owner-only profiles, direct write and unauthorized RPC denial, rollback-only scoring and retry deduplication, and two authenticated Realtime clients receiving one isolated RLS-protected change. First Realtime attempt timed out; retry with explicit authenticated JWTs and subscription settling passed, and the integrated test also passed. Final read-only check found zero test users, result rows, leaderboard rows and probe tables. No fixture scores were committed. Both production ranking categories remain disabled.
- NOT TESTED until Goal 7: live camera capture on physical devices, movement acceptance, actual pose performance and live-camera network audit. Goal 7 has not started.

### Goal 7 — QA and demo preparation

- Reinspected the supplied visual reference and captured desktop/mobile main screens, permission denial, and labelled synthetic game/results screenshots under `goal-7`. Tuned narrow catalogue layout, preview proportions and cue readability. The release loads routes on demand. Initial JS decreased from 620.87 kB / 182.60 kB gzip to 204.42 kB / 64.44 kB gzip. Camera rules and the shared MediaPipe engine are unchanged; the visual overlay rejects incomplete skeletons. Fitness online score entry is explicit, separate from local practice.
- Added copyable local diagnostics for each arena. The report contains aggregate timing/coverage counters and delegate/resolution, without camera data or coordinates. The callback-to-detector p95 is a proxy. It does not measure physical motion-to-display latency.
- PASS: `npm run build`, `npm run build:release`, `npm test` (39/39), and `git diff --check`. Headless fixtures exercised 45-second arcade expiry, personal best, score/reset/stop and synthetic squat countdown, qualifying rep, result and diagnostic export. The initial fitness fixture assertion window was too short for the real countdown plus movement; expanded the test wait and reran successfully. These are synthetic results.
- PASS: local and hosted Supabase integration scripts. Hosted read-only checks returned both production rules disabled, one leaderboard publication from prior verified registration, and zero scores/results/remaining probe tables. Positive scoring in the hosted suite is rollback-only; no test scores enter public rankings.
- Deferred: Mac Chrome/OnePlus Chrome live captures and movement, real response and sustained metrics, two-physical-device production flow, live-network privacy, actual audio and orientation/recovery. Status remains NOT TESTED except where earlier preliminary observations are explicitly recorded above. No rankings enabled. Use docs/VALIDATION.md in one consolidated operator session and docs/DEMO.md for honest pitch and recovery. Goal 8 has not started.

- PASS public rollout: Cloudflare Worker version `1fcb09b7-4aa5-4045-860b-847ad86e9660` at https://motionleague.motionleague.workers.dev. Rollback remains the Goal 6 version `936da193-3ba7-4455-bba6-11ed1531ac12` and checkpoint `63a06b8`. Public HTML and SPA fallback matched the inspected artifact; public model hash matched. Production smoke passed route/viewport checks, opt-in and permission denial, secure CPU model/WASM boot with zero camera tracks and the limited read-only request audit. Public screenshots are under `goal-7-public`.
- Observed public curl TTFB varied on this connection. Individual GETs measured 12.00 s for HTML, 24.33 s for SIMD WASM and 1.68 s for non-SIMD WASM; bounded HEAD rechecks measured 0.89 s, 1.21 s and 1.05 s respectively. All returned HTTP 200. These are point samples, not device cold-load benchmarks. Prewarm the selected browser for the demo. Implementation checkpoint `31e9101`.

### Conditional Goal 8 handoff

Operator stopped Goal 7 as PARTIAL and authorized conditional progression to Goal 8. Preserve the deployed QA release at https://motionleague.motionleague.workers.dev, Worker version `1fcb09b7-4aa5-4045-860b-847ad86e9660`, and stable release checkpoint `3978234`. No new physical evidence was supplied. Keep both unvalidated ranking categories disabled.

Defer all outstanding solo, device performance, camera lifecycle, and live-network checks and any future Goal 8 two-device multiplayer acceptance to one final consolidated MacBook and OnePlus session. Use the solo protocol in docs/VALIDATION.md and the multiplayer additions in GOALS.md. Mark deferred checks NOT TESTED until evidence exists. Goal 8 has not started.

### Goal 8 — private two-player duels

- Implemented Squat Duel first, then Obstacle Duel. Both reuse the current camera and detectors and add private rooms, link/QR/code invites, independent readiness, synchronized 45-second play, confirmed scores, shared results and rematch. Arcade uses the same 17-slot rules and displays confirmed obstacles cleared by each player. Private scores bypass solo bests and rankings. A player who stops or finishes with an uncertain score cannot produce a winner.
- Supabase migration `202612100003` adds per-account allowlisting, transactional room and result state, member-only Realtime invalidation, revisioned snapshots and fixed timing/deduplication rules. Only score events and match metadata are sent. Production Worker and Supabase were left on the Goal 7 solo release. The default release build disables duels and both hosted ranking categories remain disabled.
- PASS: `node scripts/test-duels.mjs` against local Supabase. Actual authenticated clients exercised access denial, concurrent seats, code/link joins, readiness, synchronized timestamps, Realtime revision, scoring and ownership, duplicate/out-of-order rejection, victory/defeat, arcade draw, heartbeat recovery, rematch, expiry and cleanup. Server integration cases advanced test-only end times for finalization.
- PASS: `npm run build`, `npm test` (39/39), standard and private release artifact builds, and `MOTIONLEAGUE_ARCADE_FIXTURE=1 node scripts/squat-browser-smoke.mjs` for the existing solo permission, synthetic gameplay, result and camera lifecycle flows. The private artifact was built with placeholder hosted configuration.
- PASS: `node scripts/duel-browser-smoke.mjs` and `MOTIONLEAGUE_DUEL_ARCADE=1 node scripts/duel-browser-smoke.mjs`. Separate authenticated Chrome contexts used synthetic landmarks and actual local Supabase. Both saw the same confirmed scores, 1–1 in Squat Duel and 100–100 in Obstacle Duel, completed real 45-second timers with consistent draws, rematched and saw consistent cancellation after Stop. Earlier test attempts needed longer completion waits and explicit guest re-readiness after rematch. Inspected 1440px and 390px lobby, countdown and result screenshots. Corrected a mobile arcade preview overlap with the timer. The existing public HTTPS URL returned HTTP 200.
- NOT TESTED: real MacBook/OnePlus two-player play, timing and network targets, live camera lifecycle and privacy, and remaining solo physical gates. The private HTTPS artifact has not been deployed. Local validation and isolated HTTPS setup are documented in docs/DUELS.md. Use the consolidated procedure in docs/VALIDATION.md. No Goal 9 work started.
