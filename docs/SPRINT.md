# Obstacle Run 3D source and validation

## Provenance and licenses

MotionLeague vendors the browser edition of [Saurabh's Sprint](https://github.com/Saurabh2005695/Saurabh-s-Sprint-) at `835b8404fd3bd96afea08e91d0f4fd03e627dd1e`. The upstream author is Saurabh Shriwastava. The MIT permission and copyright notice ship with the game and in the isolated release's third-party notice. The live comparison reference is the [upstream HTTPS game](https://lucent-lollipop-71a903.netlify.app/).

| Imported or excluded | Inventory and rights |
|---|---|
| Browser game | `index.html`, `css/style.css`, `js/main.js`, `player.js`, `world.js`, `collectibles.js`, `chaser.js`, `input.js`, `audio.js`, `ui.js`, `missions.js` and `storage.js` from the MIT revision, adapted where required. |
| Rendering dependency | Local Three.js r128 `lib/three.min.js`. Its MIT notice is preserved in the bundle and the complete license accompanies it. [Three.js r128 license](https://github.com/mrdoob/three.js/blob/r128/LICENSE) |
| In-game art and sound | Authored models in `assets/hero.glb`, `assets/world.glb` and `assets/course.glb`, listed in [asset attributions](ASSET_ATTRIBUTIONS.md). The upstream procedural meshes remain as the fallback when the models cannot load. Upstream music and effects are synthesized in `audio.js`; the MotionLeague page plays all sound. |
| Excluded | Unity prototype, standalone install build, source server scripts, PWA manifest/service worker, app icons, remote fonts and CDN fallback. None is required for the imported game loop or shipped to the isolated runner. |

The [public hackathon listing](https://luma.com/8w3h53m6) requires a Codex-built prototype for sports or fitness and does not publish a detailed external-source or asset policy. Private organizer rules were unavailable. The upstream game and procedural art should be credited separately from MotionLeague's camera controls, UI, deployment and multiplayer.

## Visual upgrade

![Before](media/obstacle-run-upgrade/before-desktop.jpg)
![After](media/obstacle-run-upgrade/after-desktop.jpg)

More captures: [zones](media/obstacle-run-upgrade/zones.jpg), [environments](media/obstacle-run-upgrade/themes.jpg), [moves](media/obstacle-run-upgrade/moves.jpg), [all 26 runners](media/obstacle-run-upgrade/runners.jpg) and [portrait](media/obstacle-run-upgrade/after-portrait.jpg).

| File | Role |
|---|---|
| `js/art.js` | Loads the models, owns shared materials and textures, merges scenery and disposes everything |
| `js/course.js` | Seeded patterns, difficulty per input, safe routes and cue timing |
| `js/hero.js` | Rigged runner, animation states and colours for every existing skin and board |
| `js/scenery.js` | Zone layouts, sky, fog and lighting for the four existing environments |
| `js/fx.js` | Pooled particles, rings and speed streaks |
| `world.js`, `player.js`, `collectibles.js`, `chaser.js`, `main.js` | Original rules, with a visual branch that uses the new models |

The visual upgrade left course generation, collision bounds and physics alone. Rule version 2 later replaced course generation and difficulty: see [course density](OBSTACLE_RUN_DENSITY.md). Skin, board and environment IDs are the same. A sweep bot replaces the police officer and dog. The coin shows the MotionLeague bolt in place of the rupee sign.

If a model fails to load, or no data arrives for eight seconds, the game starts with the original procedural models. The page shows download progress and only reports a loading failure after 15 seconds without any.

Physical modes and the reduced-motion setting keep a fixed field of view. Reduced motion also removes camera shake and speed streaks. Reduced 3D turns off shadows, shortens the visible street and hides the skyline.

### Render measurements

Headless Chrome on an Apple M5 Pro, ANGLE Metal, keyboard course, 240 frames:

| View | Draw calls, median | Triangles, median | Synchronous render, median | Frame spacing p95 |
|---|---|---|---|---|
| Before, 1280×720 High | 1,123 | 27,262 | 3.4 ms | 16.7 ms |
| After, 1280×720 High | 82 | 328,193 | 3.4 ms | 16.8 ms |
| Before, 390×844 Auto | 1,096 | 26,258 | 3.1 ms | 16.7 ms |
| After, 390×844 Auto | 83 | 326,771 | 1.9 ms | 16.7 ms |
| After, 390×844 Reduced 3D | 79 | 218,405 | 1.8 ms | 16.8 ms |

These figures cover the visual upgrade alone. [Later measurements](OBSTACLE_RUN_DENSITY.md#performance) cover the denser course. They come from one fast desktop GPU. No phone or integrated GPU has been measured, and triangle counts rose about twelvefold. The game folder grew from about 0.6 MB to 5 MB before compression.

### Running it

```bash
VITE_SPRINT_VALIDATION=true npm run dev
```

Open `/#obstacles`. `npm test` includes `src/sprint/obstacle-art.test.mjs`, which compares courses, collisions and player physics with and without the new models.

## What runs

- The isolated preview's `#obstacles` route uses MotionLeague components for entry, practice, HUD, pause, results, replay, gear, environments, missions and achievements. Keys, revives, mystery boxes, Lucky Spin, daily rewards and the upgrade shop are retired. Their saved values stay in local storage, unread. The same-origin child draws the MIT-licensed Three.js scene and retains its collision, character, chaser and progression systems. Its original interface is hidden and its camera and microphone permissions are denied.
- Standard motion requires enough headroom and visible shoes during automatic setup. A body-relative standing baseline and timestamped shoulder, hip, ankle and toe movement qualify a single jump during takeoff. A planted neutral interval rearms the detector. Planted lowering with knee flexion qualifies ducking. The shared arcade tracker supplies lateral step evidence and tracking status. Use the optional practice screen before a run.
- Low-impact mode explicitly opts into a paired-hand jump substitute. Keyboard and touch retain their casual controls. Local bests use independent keys for all four inputs. Previous unclassified bests remain in local storage under the prior key.
- Courses come from seeded patterns with separate settings for each input. Motion starts at 11 m/s and caps at 20 m/s. Low impact starts at 10 m/s and caps at 16 m/s. A cue names the next move on the safe route. The automatic graphics preset adjusts resolution and shadow use. The child forwards discrete sound events to MotionLeague's shared audio manager.
- Standard Duel, Tactical Duel and Live Rival use the established competitive rules and renderer. The lightweight solo path remains available at `#obstacles?classic` and on a WebGL failure. Competitive ranking gates remain disabled.

## Performance and browser evidence

This section describes the first 3D integration. Features named here that were later retired are listed above.

Headless Mac Chrome at 1280×800 with reduced 3D reported 242 render callbacks in four seconds, and 237 with the shared MediaPipe CPU pipeline processing a generated 24 fps canvas stream. Both runs had 16.7 ms p95 callback spacing. CPU inference returned 33 joints on 96/96 calls with 19.0 ms p95. The earlier runner build measured 241 and 236 callbacks respectively, with 20.2 ms p95 inference. Short headless runs do not establish an improvement in physical tracking, sustained device performance or end-to-end gesture latency.

Chromium exercises include input selection and launch, original and imported runners, character, equipment, missions, daily and upgrade menus, lane changes and sliding, collecting a coin and magnet, generated trains, collision/results, namespaced storage and desktop/mobile staging. Test fixtures insert predictable coins and obstacles to drive existing physics and callbacks. Generated landmark sequences also drive the actual 3D player to step, slide and jump, then verify pause, neutral recovery and camera cleanup. A separate browser run claimed a daily reward, used fixture coins for a magnet upgrade, activated the hoverboard and completed Word Hunt through the original letter handler. The upgrade persisted across re-entry. Extended progression, every unlock, every equipment combination and every power-up were not individually assessed. The environment selector now preserves the selected theme when starting and updating the run.

For live testing, include side-step and neutral returns, duck, genuine hop and explicitly selected low-impact jump timing, train warning lead time, framing and PiP visibility, MacBook/OnePlus sustained performance and playback, audio audibility, collision recovery and fallback. Keep physical acceptance pending and competition ranking disabled.

## Preview rollback

The isolated Worker is `motionleague-duel-validation`. Restore the preceding known release with `wrangler rollback 3547cbc0-2085-462a-8d96-75474cd6ffbd --name motionleague-duel-validation`. Verify `build-info.json` and the Obstacle Run route after rollback. The production Worker uses its own release path.
