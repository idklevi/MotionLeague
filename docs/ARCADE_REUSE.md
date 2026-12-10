# Arcade renderer reuse and attribution

MotionLeague uses a Canvas 2D adaptation of two MIT-licensed rendering helpers and an animated CC0 character and obstacle props. MediaPipe, detector state, deterministic course timing, qualification, recovery, multiplayer and rankings remain owned by MotionLeague.

## Review

All candidate repositories were cloned outside the worktree. Rendering and input source files were inspected at the commits below.

| Candidate | Commit | Findings |
|---|---|---|
| Neon Cyberpunk Runner | `22a0d0dd74f880025559235bf6139a85316da821` | MIT source. Vite/TypeScript, Three.js, pooled themed meshes, procedural audio, and postprocessing tiers. Its BrainStem GLB lacked an independently verified asset notice in the checkout. Source tests passed 111/111. Chrome rendered a running round at 1280 and 390 CSS pixels. |
| Saurabh’s Sprint | `835b8404fd3bd96afea08e91d0f4fd03e627dd1e` | MIT code, browser and Unity trees, vendored Three.js, synthesized audio and highly coupled core/UI. A round started and rendered four canvases in both Chrome viewports. No individual bundled art was cleared for import. |
| Metro Dash | `14f84e6f766d7cb8df1331033873c1e1334c6f01` | Three.js/Vite, procedural tracks, model code and audio. No repository license found. |
| Nethrenial Subway Surfers clone | `2afb6892dd6d4b925f4a2bc370ad1231061ee260` | TypeScript/Three.js; separate render pipeline, track and audio systems. No repository license found. |
| Ahmed Onour Subway clone | `1ed300dc0cf8a93ad0e891cc4a410c77b484f1c1` | Vendored Three.js and GLTF loaders, separate world/player modules and a bundled figure. No project or figure license found. |
| Relic Rush | `492bdfa61f487c9c6303f6fc000beb3a4d9ca0b0` | React/Three.js, dedicated game and sound modules, socket/Python backend, bundled media and tracked dependencies. No project or individual media license found. |
| JavaScript Racer | `3e8a060b5900755db27f899612a74a77427c853e` | Lightweight MIT Canvas projection. The README describes separate restrictions on included music and sprites. Only projection logic was selected. |
| TEB RUN | `bd6c3c8079ebc0b1b1b572a1397013bb5e878f37` | TypeScript/Canvas and MIT source with separate reserved music and game content. Reviewed as a lightweight reference. |

The public [hackathon listing](https://luma.com/8w3h53m6) describes building a prototype during the event. It does not publish detailed external-code or asset rules. Private organizer instructions were unavailable.

## Imported material

| MotionLeague file | Upstream and adaptation | License |
|---|---|---|
| `src/runner-perspective.ts` | [Mark Stent, avatar transform](https://github.com/markstent/runner/blob/22a0d0dd74f880025559235bf6139a85316da821/src/render/avatar.ts). The squash transform now preserves ground contact in Canvas pixels. The adapter supplies no jump state. | MIT, [notice](../licenses/mark-stent-runner.txt) |
| `src/runner-perspective.ts` | [Jake Gordon and contributors, road projection](https://github.com/jakesgordon/javascript-racer/blob/3e8a060b5900755db27f899612a74a77427c853e/common.js). Adapted to a fixed camera and normalized lane/depth values. | MIT, [notice](../licenses/jake-gordon-racer.txt) |
| `src/art/kenney-oopi.webp` | [Kenney Platformer Kit 4.1](https://opengameart.org/content/platformer-kit-0), `Models/GLB format/character-oopi.glb`. Baked eight frames each of idle, sprint and crouch from the character with a fixed rear camera. Added pink and orange renders of `Models/GLB format/crate-strong.glb` for normal and incoming step obstacles. Only the 48,062-byte 1280 × 640 atlas ships. | CC0 1.0, [archive notice](../licenses/kenney-platformer.txt) |

Upstream model SHA-256 `faaecd9c4a9648c8c51115cf09e3b3895685f30edaf57a298a768471f5355e2e`. Crate model SHA-256 `287aee4d599c4097cf7d386b47bad8b9c141b30633447d7905883ddee64340a0`. Shipped atlas SHA-256 `000b7707538bcfb7dbd0c1006a0d424555bbbc57b82dfae14e44a8d59cc37e45`. The private release bundles all three notices in `third-party.txt`. Three.js was used in temporary research and offline baking only. The browser downloads no 3D runtime or whole asset pack.

[Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds) is CC0. The official download returned 403 in this environment. Existing opt-in procedural reward cues remain. New music and the full audio system are still sequenced after physical gameplay reliability per the operator.

## Performance and acceptance

Chrome smoke checked an animated avatar, a scored obstacle, compact camera hide/show while the tracker stays active, Escape/Stop/replay, and mobile overflow. A ResizeObserver sizes the canvas on layout changes, keeping size reads out of the frame loop. The browser fixture checks the backing width after desktop-to-mobile viewport changes during play. A browser regression blocks the complete atlas and verifies the capsule fallback and a scored obstacle. Run it against local Vite with `MOTIONLEAGUE_ARCADE_FIXTURE=1 MOTIONLEAGUE_GRAPHICS_FIXTURE=missing-sprite node scripts/squat-browser-smoke.mjs`. Two local Chrome sessions completed Tactical Obstacle Duel with a confirmed counter, correct final scores and shared result. The fixture verified rendered lateral sprite positions and crouch frames on each client and the orange incoming crate on the receiving client. Enhanced and lightweight screenshots use synthetic joints. The private arcade chunk is 33.63 kB (12.77 kB gzip), up from 31.03 kB (11.50 kB gzip). The optional local sprite is 48.06 kB. Runtime libraries are unchanged.

| Concurrent synthetic video input | Lightweight | Enhanced |
|---|---:|---:|
| MediaPipe CPU inference p95 | 9.4 ms | 9.3 ms |
| Canvas draw p95 with CPU inference | 1.0 ms | 1.0 ms |
| MediaPipe GPU delegate under SwiftShader p95 | 68.5 ms | 75.0 ms |
| Canvas draw p95 with software GPU delegate | 0.9 ms | 1.0 ms |

The inference comparison used blank synthetic camera frames at 640 × 480, with zero pose returns and only six GPU inference callbacks per mode. Treat those GPU figures as software-rendered smoke measurements. Actual body tracking, native GPU/mobile performance, distance readability and audibility remain physical acceptance items. No leaderboard or production changes were made.

### Landmark-return benchmark

A second Chrome run used the [MediaPipe benchmark fixture](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/python/benchmark/vision/pose_landmarker/pose_landmarker_benchmark.py) `pose.jpg`, held in temporary research storage only. The harness captured the public still into a 640 × 480 canvas stream at approximately 30 fps with a three-pixel oscillation, used the actual MotionLeague Camera and Pose Landmarker Lite, and rendered a 900 × 500 arcade canvas concurrently. Each mode was measured for seven seconds after a 1.1-second warmup.

| Delegate | Renderer | 33-landmark returns | Inference p95 | Canvas draw p95 | Frame interval p95 |
|---|---|---:|---:|---:|---:|
| GPU via SwiftShader | Lightweight | 54/54 | 50.2 ms | 1.0 ms | 33.5 ms |
| GPU via SwiftShader | Enhanced | 56/56 | 51.6 ms | 1.0 ms | 50.0 ms |
| CPU | Lightweight | 206/206 | 12.1 ms | 1.0 ms | 16.7 ms |
| CPU | Enhanced | 205/205 | 12.2 ms | 1.0 ms | 16.7 ms |

The static-image workload verifies concurrent detection and rendering. It does not exercise physical movement, show native GPU acceleration, or establish a production frame-rate target. The SwiftShader runs showed weaker frame pacing with Enhanced graphics even though direct Canvas callback timings were similar.
