# PhysTris integration and tracking audit

## Reference and permissions

The browser implementation was retrieved from the operator-authorized [PhysTris Motion Arcade site](https://phystris-motion-arcade.blitheepoch128.chatgpt.site/). Its served HTML, seven imported modules, stylesheet, icon, manifest and service worker were inspected. The reported Windows checkout and commit `1f6733c` were not accessible on this Mac. Sites did not list an editable checkout. The served bytes are the verified source baseline and must not be attributed to an unverified Git revision.

The [SherlockWalker repository](https://github.com/SherlockWalker/phystris) was cloned with all 20 commits and inspected at `386f163`. No reuse license was found in the working tree or Git history. No source, graphics, binaries or bundled model were imported from it. The upstream dependency and installation files use OpenCV, Python MediaPipe, FastAPI, Uvicorn and Pynput. The repository is a controller prototype, with no local falling-block engine to extract.

## Tracking differences

| Layer | SherlockWalker reference | Authorized browser implementation | MotionLeague |
|---|---|---|---|
| Capture/inference | Fixed OpenCV camera index 1, mirrored BGR-to-RGB frames, async MediaPipe LIVE_STREAM, bundled model whose installer references Full | Browser 480 × 360 at 24 fps ideal, capped at 30, MediaPipe .21 Lite, GPU then CPU, .55 detection/tracking thresholds, video-time dedupe with cost-sensitive pacing | Browser 640 × 480 at 30 fps ideal, MediaPipe .17 Lite, GPU then CPU, unique presented-frame gate and 150 ms freshness checks |
| Controls | Any landmark above .5 visibility can enter a corner box. One-shot rotation at .40 s cooldown, lateral .35 s DAS/.12 s ARR, vertical frame lines for postures and 1.2 s jump window. Emits OS keys. | Shoulder-width reference after 12 neutral observations, .55 visible shoulders, body-relative hand/lean/head/hip thresholds, 78/140 ms activation dwell, 240 ms cross-action cooldown, configurable held repeats and neutral re-arm | Activity-specific pose gates and movement phases. Squat requires a complete measured cycle. Jacks requires coordinated limbs. Arcade requires lateral displacement and timed obstacle qualification. |
| Loss/calibration | No learned neutral. Soft drop released on missing pose; shutdown clears OS keys. | Shoulder-only calibration supports seated play, optional current-pose fallback after 8.5 s. Gesture loss resets held classification after 550 ms; gameplay pauses after 900 ms and resumes after neutral recovery. | Detection and movement qualification tracked separately, never score stale frames, resume only after required joints return. |

The browser implementation is more permissive in the joints it needs because lateral leaning and hand gestures are valid game inputs. That explains easier setup for PhysTris on paper. It is not evidence that its pose model detects better or that raising a hand should qualify an existing fitness rep or timed lane dodge.

## Reuse and adaptations

- `src/phystris/{engine,gestures,render,storage}.mjs` reuse the authorized served modules with line endings normalized. All seven solo mode configurations, seeded bag, scoring, hold, collision, rotation, drop, line clear, ghost and rendering remain intact.
- The authorized app, synthesized audio and stylesheet were adapted for route-local mounting, shared MotionLeague audio preferences, scoped styling and cleanup. The standalone service worker is not registered by the SPA. No third-party graphics, recordings or fonts were added.
- The camera adapter preserves the standalone MediaPipe Lite model choice, confidence settings and cost-sensitive pacing with MotionLeague's existing camera ownership, option profile and presented-frame scheduler. It uses the repo's pinned .17 runtime. The .21 original remains independently runnable at the reference site. Original MotionLeague modes retain their default camera profile and qualification rules.
- Local scores preserve mode, input type and Daily Challenge date. Achievements derive from held local records. Match history and win/loss totals come from completed room responses. Solo remains playable offline after the route has loaded. Cold offline installation is not provided.
- Clean rollback baseline before integration is `ba58eb9`. Do not remove the standalone deployment.

## Baseline evidence

The published reference entered keyboard gameplay in Chrome. On the extracted local standalone, all seven modes entered play, accepted keyboard input and paused. Entry time including fixed countdown and harness interactions was 1,847–1,857 ms. A 12-second experiment with a public MediaPipe static image under SwiftShader returned one valid inference (first callback 885 ms, inference 4,946 ms), no calibration and no unexpected actions. That run is too small and too artificial to compare native GPU performance or live movement.

The public Python checkout was inspected but not launched with OS macros or a physical camera. No physical operator evidence has been added.

### CPU baseline comparison

Chrome received the same public still-image stream at 480 × 360, 24 fps with a small oscillation. All returned inferences in this experiment produced 33 landmarks. The standalone .21 runtime was forced to use CPU for this comparison. First callback timing includes camera/model startup and differs in cache and hosting path.

| Configuration | First callback | Observations / rate | p95 steady inference |
|---|---:|---:|---:|
| Standalone .21 | 2,775 ms | 83 / 18.8 Hz | 18.5 ms |
| Existing MotionLeague .17 defaults | 229 ms | 162 / 23.5 Hz | 18.0 ms |
| Integrated PhysTris .17 with initial 45 ms pacing | 229 ms | 85 / 12.2 Hz | 21.4 ms |
| Integrated PhysTris .17 with 40 ms pacing | 246 ms | 89 / 12.6 Hz | 21.9 ms |
| Integrated PhysTris .17 with final 28 ms pacing and 1.6× inference-cost backoff | 554 ms | 164 / 23.5 Hz | 18.3 ms |

A timer based on callback arrival and a 2.4× inference-cost multiplier skipped frames even with a lower 40 ms floor. The final PhysTris profile keeps the 24 fps capture target and increases the observed cadence to 23.5 Hz on this fixture. Existing games retain their original profiles. These tests do not establish movement accuracy, native GPU response, CPU utilization, memory usage or exercise recognition superiority.

## Private pilot protocol and privacy

The independently implemented PhysTris room client and RPC run only in the isolated, allowlisted pilot. Two authenticated room members share a server-clock countdown and deterministic piece seed. The room exchanges bounded board snapshots, scores and line counts. Every two opposing lines adds one deterministic garbage row with a separate seed so attacks do not perturb either player's piece bag. Rooms support one-click invitations, codes, readiness, a 120-second time limit, loss/rematch, explicit cancellation and a 12-second disconnect grace period. Transient reconnection in the same tab keeps the game in memory. Reloading an active match does not reconstruct the prior local board.

RPCs check current pilot membership and room membership, and the room table denies direct reads and writes from client roles. Board snapshots are client reports and cannot serve as ranked evidence. PhysTris does not transmit camera frames, landmarks or audio. The existing video modes for other activities are separate. PhysTris video rooms, public rankings and server-side replay verification are outside the implemented pilot.

## Test scope

- 88 unit tests and both Cloudflare release builds passed. The four existing activities passed local Chrome automatic entry and synthetic scoring with their existing rules.
- Chromium and WebKit exercised all seven modes, keyboard movement, rotation, hold, hard drop, scoring and pause. Firefox did not start in the host sandbox.
- Chromium desktop and mobile synthetic pose fixtures exercised shoulder calibration, hard-drop scoring and re-arm, tracking pause, neutral recovery, route cleanup, reduced motion and horizontal layout. Screenshots are labeled synthetic.
- Independent Chromium contexts exercised allowlist denial, invitation, countdown, equal seeded piece queues, opponent score, transient disconnect/reconnect, match outcomes, rematch and leave against local Supabase and the isolated HTTPS deployment. Hosted test identities and their rooms were removed. A separate local prepared-board fixture cleared two lines through the game engine and verified exactly one garbage row on the opponent board. Web Audio opt-in, oscillator creation, mute and context teardown passed.
- Real camera gesture success, false positives, gesture-to-action latency, resource usage on physical devices and physical two-device play remain unverified.

## Native MotionLeague interface

The isolated preview uses the existing MotionLeague typography, palette, arcade cover dimensions, navigation, preparation and camera recovery UI, score feedback and result ticket. PhysTris uses the same ArenaAudio manager as other games. The board renderer, game modes, tracking thresholds and private room protocol remain as described above. The public build retains the previous shell pending separate release approval. The isolated redesign can be reverted with Worker version `3564f959-6eb9-4db3-87b8-99ac9cd7c773`.

## Hand-gesture dispatch audit

The authorized standalone and checkpoint `8d32da4` used the same recognizer, apart from line endings. Both used 0.55 visibility for wrists and shoulders. The one-hand threshold required elevation of 0.48 shoulder widths and the occlusion sentinel was smoothed as a low wrist measurement. The old recognizer qualified a single raised hand after 78 ms. Its one-shot neutral latch then prevented the second raised wrist from becoming a drop. Identical synthetic 25 ms samples produced no action for a 0.23-width lift on the standalone and one counterclockwise rotation on the candidate. Hands staggered by 170 ms produced a rotation in the standalone and one drop in the candidate.

The new recognizer uses visible shoulders at 0.55 and wrists at 0.42, with separate 0.12-width activation and 0.02-width release thresholds at default sensitivity. Both wrists must be visible for hand raises. Rotation waits 250 ms to give the second hand time to join, while a paired raise qualifies after 80 ms. A complete neutral interval of 75 ms rearms one-shot gestures. Mirror preference continues to affect lateral lean, while left and right wrists remain anatomical MediaPipe IDs. Wrist elevation is relative to the same-side shoulder and does not depend on a head landmark or straight arms.

The frame pipeline distinguishes landmark availability, recognition, dispatch and engine acceptance. Countdown observations can confirm neutral but cannot consume or dispatch a shot. Square-piece rotations and blocked moves retain their existing engine behavior. Advanced diagnostics retain up to 192 in-memory observations and copy only on explicit request. Single-pose tracking can guard against abrupt pose changes but cannot identify a particular person from landmarks alone.

## December 2026 redesign

This section describes the current game. The sections above record how it was first integrated, and their interface details are historical.

### Rules are unchanged

Scoring, falling speed, piece order, turning, holding, lock timing and every mode are the same as before, so old and new scores remain comparable and keep the same leaderboard categories. No migration is needed. `src/phystris/rules.test.mjs` replays fixed pseudo-random games in all seven modes and compares the results with values recorded from the engine at commit `d8e3e2c`. If that test fails, the rules have changed and new scores need a new rules version.

The speed curve was reviewed and kept. Classic starts at 900 ms per row and each level takes 17% off that, down to a floor of 80 ms. A level lasts six lines. The screen now shows progress to the next level, so a speed increase does not arrive unannounced.

Two display names became shorter: Classic Motion is now Classic, and Daily Challenge is now Daily. Their stored identifiers did not change.

### Playing

- **Board.** It fills the height of the window. The landing spot is a solid outline with a tinted path above it. The frame turns pink when the stack is near the top. In Survival, a strip under the board fills up before each rising row. In Workout with the camera, the same strip shows progress to the movement bonus.
- **Feedback.** Cleared rows open from the middle and the rows above fall into place. A label names the clear and its points, and adds combos, new levels and a new best. Dropping a piece only moves the score, so nothing covers the stack. These effects never delay the rules. With reduced motion, the particles, trail, shake and sliding are off.
- **Keyboard.** Arrow keys or WASD move, turn and speed up the fall. Z turns back, Space drops, C or left Shift holds, and P or Escape pauses. Enter starts, resumes and replays. A held key repeats after 165 ms and then every 42 ms. It used to take 245 ms and 125 ms. The newest direction wins when both are held.
- **Touch.** Buttons sit under each thumb. The board also accepts gestures: tap to turn, slide to move, pull down to lower and flick down to drop. Tapping the hold card holds.
- **Camera.** Gesture recognition and its thresholds are unchanged. A bar under the preview shows how far the player leans and where a lean becomes a move. The small figures light up when a move is recognized.

### Interruptions

A camera run now survives losing sight of the player, a hidden tab or an unplugged camera. The game pauses, keeps the board and score, and starts the camera again on resume. The score stays a camera score unless the player continues with other controls. A run that mixes controls is saved on the device only, as before, and the result says so.

### Source

| File | Purpose |
|---|---|
| `engine.mjs` | Rules. It also reports the last lock so the screen can animate it. |
| `render.mjs` | Board, blocks and effects |
| `controls.mjs` | Held-key repeat and board gestures |
| `guide.tsx` | Drawn control guides and touch buttons |
| `app.mjs` | Phases, camera, sound, records and results |

`node scripts/phystris-smoke.mjs keyboard|touch|camera|failures|leave` runs the browser checks. Set `BROWSER=firefox` to use Firefox. The camera checks use synthetic landmarks and are not evidence of real camera play.

### Manual checks still to do

1. Choose Camera and select Try the moves. Each figure should get a tick as you do its move.
2. Start a round. Lean until the marker enters the blue area. The piece should move at a pace you can stop where you want.
3. Raise one hand to turn and both hands to drop. Raising both should never turn the piece first.
4. Walk out of view, then return with your hands down. The same round should continue after a countdown.
5. Turn sound on and play to level 2. Drops, clears and the new level should be easy to tell apart.
6. On a phone, play a round upright and one sideways with the buttons, then try the board gestures.
