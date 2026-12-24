# IRLSurfer controls for Obstacle Run 3D

[IRLSurfer revision ec4454e7d2c954ed88b8f345887f63b71760848f](https://github.com/OJ102/IRLSurfer/tree/ec4454e7d2c954ed88b8f345887f63b71760848f) is MIT-licensed, copyright 2026 Om Jadhav. Its unmodified notice ships in `sprint/IRLSURFER-LICENSE.txt` and the isolated third-party notices. MotionLeague retains the Saurabh's Sprint and Three.js notices separately.

| Imported source | Integration |
|---|---|
| `detector.ts`, `landmarks.ts`, `config.ts`, `gestures.json` | Original body-space normalization, visibility, two-second calibration, adaptive center, lane hysteresis, displacement, velocity, and cooldowns. The browser core is unchanged apart from the config file path. |
| `pose.ts` | Original browser MediaStream and MediaPipe VIDEO wrapper, 640×480 ideal front camera, no microphone, Lite model and GPU-to-CPU fallback. Adapted for MotionLeague's pinned local WASM/model, permission-first startup, resource ownership, and unique decoded-frame scheduling. Optional developer CPU override remains available. |
| `filters.ts` | The imported One Euro filter smooths only visible preview coordinates. The preview draws MotionLeague's own marks on the hands and shoulders. The `hud.ts` skeleton renderer was used until December 2026 and has been removed. The original browser detector consumes unfiltered landmarks. |

The reference lockfile resolves the SDK to 0.10.35 and its PoseTracker defaults to a 0.10.14 CDN WASM path. MotionLeague uses its already verified 0.10.17 package with matching local WASM and the same Lite v1 task. No second model or camera starts for the 3D runner. Drawing stops when the preview is hidden; inference and controls continue. The iframe receives discrete inputs only. The selected low-impact mode still has its paired-hand alternative. Standard motion ignores hands as a jump trigger. The detector uses torso trajectory as a monocular proxy for hopping and has no separate shoe requirement.

The adapter delivers all ordered lane events to the real player, including a direct cross-track step's two lane changes. An extended tracking gap pauses the casual runner and resumes on a valid torso observation without another standing calibration. Existing keyboard, touch, competitive and lightweight routes keep their separate input rules. Gameplay continues to advance automatically.

The old countdown rendered its numeral in yellow over the shared yellow countdown tile and put an 86%-opaque scrim over the scene. Sprint now renders its own outlined cream numerals and lime GO over the live 3D view, with shared countdown audio and reduced-motion support. Recovery uses a compact banner; pause, revive and results remain native dialogs and result screens.

## Validation

- Original IRLSurfer ran locally in Chromium, opened a generated camera stream, built successfully, and passed 58 upstream unit tests.
- Original and integrated detectors emitted identical mapped events on independently authored timed torso traces: two hops, duck, lateral crossing and return. Hands-only, mild jitter and tracking-loss traces added no unwanted actions.
- MotionLeague passed 107 tests and the TypeScript/Vite build. Chromium drove the actual Three.js scene through lateral transitions, slide, hop, barrier clearance, tracking pause/recovery, camera hide, native pause, revive prompt and results.
- In a four-second reduced-3D Mac headless run, rendering produced 242 callbacks without inference and 237 with CPU pose estimation on an independently generated 24 fps canvas stream. Render p95 spacing was 16.7 ms and 16.8 ms respectively. The model returned 33 landmarks in 96/96 calls, with 20.6 ms p95 inference. This is a synthetic workload.
- Physical calibration, hops, crouch, lane changes, audio timing and sustained mobile performance are NOT TESTED. Production and rankings are outside this release. Roll back only the isolated Worker to the preceding verified version `58c1d514-db69-48c0-beaa-86912767e113` if needed.
