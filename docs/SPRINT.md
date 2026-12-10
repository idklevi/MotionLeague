# Obstacle Run 3D source and validation

## Provenance and licenses

MotionLeague vendors the browser edition of [Saurabh's Sprint](https://github.com/Saurabh2005695/Saurabh-s-Sprint-) at `835b8404fd3bd96afea08e91d0f4fd03e627dd1e`. The upstream author is Saurabh Shriwastava. The MIT permission and copyright notice ship with the game and in the isolated release's third-party notice. The live comparison reference is the [upstream HTTPS game](https://lucent-lollipop-71a903.netlify.app/).

| Imported or excluded | Inventory and rights |
|---|---|
| Browser game | `index.html`, `css/style.css`, `js/main.js`, `player.js`, `world.js`, `collectibles.js`, `chaser.js`, `input.js`, `audio.js`, `ui.js`, `missions.js` and `storage.js` from the MIT revision, adapted where required. |
| Rendering dependency | Local Three.js r128 `lib/three.min.js`. Its MIT notice is preserved in the bundle and the complete license accompanies it. [Three.js r128 license](https://github.com/mrdoob/three.js/blob/r128/LICENSE) |
| In-game art and sound | Procedural Three.js meshes, materials, lighting, shadows and effects for characters, hoverboards, trains, scenery, barriers, pursuers and collectibles. Coin and letter textures are drawn procedurally. Original music and effects are synthesized in `audio.js`. No external model, font, recording or texture download is required. |
| Excluded | Unity prototype, standalone install build, source server scripts, PWA manifest/service worker, app icons, remote fonts and CDN fallback. None is required for the imported game loop or shipped to the isolated runner. |

The [public hackathon listing](https://luma.com/8w3h53m6) requires a Codex-built prototype for sports or fitness and does not publish a detailed external-source or asset policy. Private organizer rules were unavailable. The upstream game and procedural art should be credited separately from MotionLeague's camera controls, UI, deployment and multiplayer.

## What runs

- The isolated preview's `#obstacles` route uses MotionLeague components for entry, practice, HUD, pause, results, replay, gear, environments, missions, achievements, daily rewards, Lucky Spin, mystery boxes and shop. The same-origin child draws the MIT-licensed Three.js scene and retains its collision, character, chaser and progression systems. Its original interface is hidden and its camera and microphone permissions are denied.
- Standard motion requires enough headroom and visible shoes during automatic setup. A body-relative standing baseline and timestamped shoulder, hip, ankle and toe movement qualify a single jump during takeoff. A planted neutral interval rearms the detector. Planted lowering with knee flexion qualifies ducking. The shared arcade tracker supplies lateral step evidence and tracking status. Use the optional practice screen before a run.
- Low-impact mode explicitly opts into a paired-hand jump substitute. Keyboard and touch retain their casual controls. Local bests use independent keys for all four inputs. Previous unclassified bests remain in local storage under the prior key.
- Motion obstacles appear one at a time on an open track with two other lanes clear. The motion run starts at 11 m/s and caps at 20 m/s. A lightweight warning identifies the nearest hazard. The automatic graphics preset adjusts resolution and shadow use. The child forwards discrete sound events to MotionLeague's shared audio manager.
- Standard Duel, Tactical Duel and Live Rival use the established competitive rules and renderer. The lightweight solo path remains available at `#obstacles?classic` and on a WebGL failure. Competitive ranking gates remain disabled.

## Performance and browser evidence

On headless Mac Chrome at 1280×800 with the reduced 3D preset, a four-second animation sample measured 241 callbacks without MediaPipe and 236 alongside real CPU inference on a generated 24 fps canvas stream made from a public pose still. Both p95 callback spacings were 16.8 ms. MediaPipe returned 33 joints on 95/95 observed calls with p95 inference 20.2 ms. This short benchmark does not measure device thermals, real motion accuracy, or mobile GPU performance.

Chromium exercises include input selection and launch, original and imported runners, character, equipment, missions, daily and upgrade menus, lane changes and sliding, collecting a coin and magnet, generated trains, collision/results, namespaced storage and desktop/mobile staging. Test fixtures insert predictable coins and obstacles to drive existing physics and callbacks. Generated landmark sequences also drive the actual 3D player to step, slide and jump, then verify pause, neutral recovery and camera cleanup. A separate browser run claimed a daily reward, used fixture coins for a magnet upgrade, activated the hoverboard and completed Word Hunt through the original letter handler. The upgrade persisted across re-entry. Extended progression, every unlock, every equipment combination and every power-up were not individually assessed. The environment selector now preserves the selected theme when starting and updating the run.

For live testing, include side-step and neutral returns, duck, genuine hop and explicitly selected low-impact jump timing, train warning lead time, framing and PiP visibility, MacBook/OnePlus sustained performance and playback, audio audibility, collision/revive recovery and fallback. Keep physical acceptance pending and competition ranking disabled.
