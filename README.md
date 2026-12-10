# MotionLeague

Camera-controlled arcade and fitness games for Chrome. MediaPipe pose inference runs in the browser. Supabase handles anonymous profiles, authoritative timing and score receipts, and allowlisted private rooms.

| Arena | Activities |
|---|---|
| Fitness | Squat Challenge, 45 seconds. Jumping Jacks, 30 seconds, scoring coordinated open–close movement including qualifying step-jacks. |
| Arcade | Obstacle Run, 17 cues in 45 seconds. Rapid Dodge, nine cues in 30 seconds. Both use controlled steps and ducks. |

The [stable public release](https://motionleague.motionleague.workers.dev/) remains on the previous solo build. The [isolated preview](https://motionleague-duel-validation.motionleague.workers.dev/) has all four activities, synchronized private competition and a separate **Tactical Obstacle Duel**. Private matches remain unranked. Physical acceptance is **NOT TESTED** and public ranking gates remain disabled.

Tactical players earn one charge per confirmed ordinary obstacle. At center between cues, lower both hands, then hold both hands overhead to spend three charge on a later safe side-step reversal. A delivered counter is worth 150 to the player who clears it, or 50 to the sender if the recipient misses with valid tracking. See [private play](docs/DUELS.md), [physical validation](docs/VALIDATION.md), and [deployment and rollback](docs/DEPLOYMENT.md).

## Run locally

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

The suite creates a uniquely named local fixture category and two temporary users, exercises real Auth, PostgREST, PostgreSQL RLS and cross-client Realtime, and removes users and category on exit. It never enables the production squat category. Local-only practice works with no Supabase URL or when online session creation fails. Private rooms and outcomes use a separate validation allowlist and do not appear in solo ranked history.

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
