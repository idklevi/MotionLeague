# MotionLeague

**Move to play.** MotionLeague turns an ordinary webcam into an input for browser arcade games and fitness challenges. It gives players a way to move and play competitively without buying a motion controller or installing a desktop app.

[Play the public release](https://motionleague.motionleague.workers.dev/) · [Open the isolated validation preview](https://motionleague-duel-validation.motionleague.workers.dev/)

![MotionLeague homepage above its six games: Obstacle Run, Beat Strike, PhysTris, Squat Challenge, Jumping Jacks and Push-up Battle](docs/images/motionleague-overview.jpg)

*Captured in December 2026 from automated browser runs. The fitness players are synthetic test poses, and the scores are test data.*

The preview includes experimental features and allowlisted private multiplayer. Screenshot input and automated testing do not establish real-world movement accuracy.

## Games

| Category | Activity | Implementation |
| --- | --- | --- |
| Motion Arcade | Obstacle Run | Three.js runner based on Saurabh’s Sprint, with IRLSurfer standing calibration, motion controls and a compact skeleton camera preview. Tactical competition is a private validation mode. |
| Motion Arcade | Beat Strike | Two-handed rhythm game with full songs and concert stages that follow the music. Scores stay on the device. Players can add their own recordings, which stay on their device and are gone when the page closes. [Guide](docs/BEAT_STRIKE.md). Rapid Dodge, which it replaces, keeps its past scores. |
| Motion Arcade | PhysTris | Falling-block motion, keyboard and touch play with seven solo variations. Includes daily challenges, achievements, local records and a practice screen for the camera moves. Private rooms are a validation feature. |
| Fitness Arena | Squat Challenge | Side-on controlled repetitions, practice and a timed challenge raced against your best round. |
| Fitness Arena | Jumping Jacks | Full-body jump recognition with independent arm and foot returns, practice and a timed challenge raced against your best round. |
| Fitness Arena | Push-up Battle | Head-on raised-plank calibration, hands-free countdown, untimed practice and a 45-second challenge. Standard Duel and Live Rival require pilot access. |

Physical verification and feature availability are tracked in [Implementation status](IMPLEMENTATION_STATUS.md). The [public Hall of Fame](https://motionleague.motionleague.workers.dev/#rankings) has opt-in casual leaderboards for all six games, with separate categories, UTC periods and personal records. Browser-reported casual scores are labelled Beta. Verified competitive rankings remain disabled pending physical acceptance.

![Obstacle Run in a local build, driven by a scripted player: motion settings above, keyboard below](docs/media/obstacle-run-density/after-motion-keyboard.jpg)

[Mobile countdown screenshot](docs/media/obstacle-run-mobile.png)

![PhysTris clearing four rows, from a browser test with a prepared board](docs/media/phystris.png)

## Architecture and privacy

React and TypeScript drive the Vite application. MediaPipe Pose Landmarker Lite runs on-device. One shared camera lifecycle feeds timestamped landmark observations to game-specific calibration and movement detectors. Canvas 2D renders the lightweight games. An isolated Three.js document renders the preview’s casual endless runner and receives discrete game actions.

Supabase handles anonymous authentication, RLS, private room state, score claims and Realtime updates. The server validates scoring protocol and timing. Private Live Rival video uses mutually authorized WebRTC sessions. The pose pipeline does not send camera frames, continuous landmarks or microphone audio. Read the [technical specification](docs/TECHNICAL_SPEC.md), [private duel design](docs/DUELS.md) and [Live Rival boundaries](docs/LIVE_RIVAL.md).

```mermaid
flowchart LR
    Camera --> Pose["On-device MediaPipe"]
    Pose --> Movement["Activity-specific tracking and gestures"]
    Movement --> Game["Game rules, rendering and audio"]
    Game --> Backend["Supabase Auth, RLS and Realtime"]
    Camera -. "Mutual consent in a private room" .-> Rival["Live Rival WebRTC"]
```

Opt-in procedural music and sound cues share music, effects and master mute preferences. Large score and repetition popups provide the same essential feedback without sound. Tactical Duel and Live Rival are restricted pilot features. Physical movement and two-device acceptance remain separate from the automated checks.

## Run locally

Use Node 22.12 or newer and Chrome. A camera is optional for keyboard, touch and offline development.

```sh
npm ci
mkdir -p public/pose
curl -fL https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task -o public/pose/lite-v1.task
npm run dev
```

Copy [.env.example](.env.example) to `.env.local` for optional browser configuration. Only use the public Supabase publishable key. Private pilot modes require the isolated project and allowlist. The production and validation systems use separate databases.

```sh
npm test
npm run build
npm run build:release -- --offline-preview
```

For the same synthetic browser and dependency checks as CI, install Chrome and run `bash scripts/ci-check.sh`. Set `CHROME_BIN` if Chrome is outside your PATH. See [validation and physical checks](docs/PHYSICAL_ACCEPTANCE.md).

## Contributions and releases

Work on `develop` for isolated validation and use `feature/*` for larger changes. Approved stable releases use `main`. Read [CI, release gates and rollback](docs/RELEASES.md), [deployment configuration](docs/DEPLOYMENT.md), and [security reporting](SECURITY.md).

The [third-party inventory](docs/ATTRIBUTION.md) distinguishes MotionLeague work from upstream code and assets. Third-party notices apply to their respective components. This repository does not assign a project-wide open-source license.
