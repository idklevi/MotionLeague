# MotionLeague — Codex starter kit
**Specification only. No application code, accounts, infrastructure or deployment has been created. Begin implementation only after official event start and in accordance with event rules.**

## Start here
1. Extract this archive. Open the inner `MotionLeague_Codex_Kit` directory as the Codex workspace. Do not open the entire Downloads folder.
2. Keep the supplied files. `AGENTS.md` is the durable repository instruction file. `PLAN.md` is the active scope/timing authority. `DESIGN.md` is the visual authority. `docs/TECHNICAL_SPEC.md` preserves the Phase 9 technical specification unchanged (historical scope/order/design/fallback wording is overridden as described in AGENTS.md). `GOALS.md` contains the actual goal commands. `IMPLEMENTATION_STATUS.md` is an empty evidence/status template. `references/` contains the visual reference only; never ship it as app art.
3. Have a MacBook Pro M5 Pro, OnePlus 12R, Chrome on both, stable stands and a clear play area; Node compatible LTS, npm, Git, Codex with Goals support, Supabase and Cloudflare accounts. Verify existing tools (`node -v`, `npm -v`, `git --version`, `codex --version` if using CLI). No need to install again if already supported. Check current event rules before creating resources or building. Supabase free-tier Mumbai if available, Cloudflare static assets. Authenticate through official UI/CLI when requested; do not paste secret keys into chat or commit `.env` files.
4. Optional: keep the original `MotionLeague_Complete_Research_Archive.zip` OUTSIDE the project folder, as historical research backup, not required build input. It contains 594 evidence records plus earlier experiments; no need to reread everything during event. No dataset downloads or model training needed.
5. At official start, send the ordinary initialization prompt below. Then activate only one command from GOALS.md at a time, in order. Confirm actual physical tests yourself. Never let a goal silently advance or consume the entire event.

## Initial message (ordinary prompt, not /goal)
Read AGENTS.md, PLAN.md, DESIGN.md, GOALS.md, IMPLEMENTATION_STATUS.md and inspect references/gaming-landing-page.jpg. Read docs/TECHNICAL_SPEC.md in full; resolve conflicts using AGENTS.md's explicit precedence. Inspect the workspace and installed tooling. Report the execution sequence, any indispensable prerequisites and any conflicts. Do not implement yet. Wait for my Goal 1 command. Build Fitness Arena first, including its complete solo competitive experience, then Motion Arcade. Use the exact visual reference as inspiration, not as a production asset. Maintain actual evidence and do not fabricate tests, scores or deployment.

## Goal operation
Official guide: https://developers.openai.com/cookbook/examples/codex/using_goals_in_codex
`/goal <objective>` activates a persistent goal in the current thread. `/goal` shows status; `/goal pause`, `/goal resume`, `/goal clear` manage it on supported Codex builds. Use the app controls if available. Goals may stop on a budget limit; that is not the same as a reliable wall-clock timer. Set your own alarms. Review the status and checkpoint, then clear/replace the finished goal if needed before starting the next one. If interrupted, reopen the same workspace and ask Codex to read AGENTS.md and IMPLEMENTATION_STATUS.md; resume the same unfinished goal, not a new unrelated implementation.

## Deployment credentials
Codex should create `.env.example` with public browser settings when Goal 4 begins (typically VITE_SUPABASE_URL and a public publishable/anon key, subject to SDK documentation). Store values in `.env.local` or provider environment settings, never secrets in client bundle. Service-role key is never a VITE variable. Confirm before creating paid resources. Use Git checkpoints after each goal; do not push credentials or the private design reference.

## What is shipped
Only specification files and the supplied reference image. No dependency lockfile, app scaffold, SQL migration, model weights, or completed implementation is included. Codex creates those after the event starts. All physical tracking thresholds and schedules are provisional until validated.

## Goal 1 local probe

Use Node 22.12+ and run `npm ci`. The install copies the matching MediaPipe 0.10.17 WASM files into the local public folder. Fetch the versioned Lite model from Google's distribution:

```sh
curl -fL https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task -o public/pose/lite-v1.task
echo '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a  public/pose/lite-v1.task' | shasum -a 256 -c
npm test
npm run build
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open http://127.0.0.1:5173/ in Chrome. With the Android test phone connected and USB debugging authorized, run `adb reverse tcp:5173 tcp:5173` and open the same URL on the phone. Remove the mapping after testing with `adb reverse --remove tcp:5173`.

## Local competition backend

Run Docker Desktop, then start an isolated local Supabase stack from this workspace:

```sh
npx supabase@3.6.0 start --exclude storage-api,imgproxy,postgres-meta,studio,mailpit,edge-runtime,logflare,vector,supavisor
```

Copy `.env.example` to `.env.local` and set the local API URL and **publishable** key printed by the CLI, then restart Vite. Only use a publishable or legacy `anon` key. The migration keeps the squat category disabled until physical acceptance. The profile form creates a persistent anonymous identity on demand. Ranked results come from timing and event validation on the server, which cannot verify physical movement.

Run the integration suite against the isolated localhost stack using its public key:

```sh
MOTIONLEAGUE_TEST_PUBLISHABLE_KEY='<local public key>' node scripts/test-competition.mjs
```

The suite creates a uniquely named local fixture category and two temporary users, exercises real Auth, PostgREST, PostgreSQL RLS and cross-client Realtime, and removes users and category on exit. It never enables the production squat category. Local-only practice works with no Supabase URL or when online session creation fails. Private multiplayer match history is deferred with rooms and matches.

## Obstacle Run

Open Motion Arcade → Obstacle Run. Face the camera with your full body in view, calibrate upright in the middle, and try the movement controls in practice. Start the 45-second unranked course from center. Step or duck when cued, remain in position through impact, and skip any movement you cannot make comfortably. The local personal best is stored in this browser. The separate `obstacle-run-v1` Supabase category ships disabled pending physical acceptance.

The headless UI fixture runs only when explicitly requested by the smoke script. It intercepts the development camera module inside the test browser and supplies deterministic landmarks without opening a camera. It is not included in the production bundle.

```sh
MOTIONLEAGUE_ARCADE_FIXTURE=1 node scripts/squat-browser-smoke.mjs
MOTIONLEAGUE_ARCADE_FIXTURE=1 MOTIONLEAGUE_FULL_ARCADE=1 node scripts/squat-browser-smoke.mjs
```

Set `MOTIONLEAGUE_SCREENSHOTS` to capture labelled fixture gameplay and responsive setup screenshots.

## Public deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the hosted Supabase and Cloudflare release, verification, and rollback steps.

## Hackathon submission

[Play MotionLeague](https://motionleague.motionleague.workers.dev/) in Chrome. No install is needed. Enable the camera after selecting Fitness Arena or Motion Arcade. Both play solo. Rankings stay disabled until each mode passes physical acceptance.

- [Pitch, demo and recovery](docs/DEMO.md)
- [Combined device validation and copyable metrics](docs/VALIDATION.md)
- [Deployment, rollback and infrastructure](docs/DEPLOYMENT.md)
- [Implementation status and test evidence](IMPLEMENTATION_STATUS.md)

On-device MediaPipe supplies the game input. Supabase checks scoring protocol, not physical activity. See the status log for actual device evidence and remaining limitations.
