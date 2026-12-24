# Beat Strike

Beat Strike is a rhythm game played with both hands in front of the camera. Rings close on six targets around the player's shoulders, and a wrist has to arrive as the ring meets the target. It replaces Rapid Dodge in the Motion Arcade. The route is `#beat-strike`, and old `#rapid-dodge` links open it.

Obstacle Run is an endless runner steered by stepping, ducking and jumping. Beat Strike is played standing or sitting in one place, with charts tied to a recording and a concert stage that follows its sections.

## Play it

```bash
npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173/#beat-strike` (or the port Vite prints).

1. Pick a song, a difficulty and an input, then press **Play**.
2. With the camera, stand or sit so that your shoulders and all six targets fit in the picture. Hold still for about a second.
3. The first play runs a short warm-up. **Skip** leaves it, and **Practice** plays it again later.
4. Reach the diamonds with your left hand and the circles with your right. A bar joins two targets that should be hit together.

The keyboard uses Q, A and Z for the left hand and P, L and M for the right. Touch uses the targets themselves. Escape pauses. Camera, short-reach camera, keyboard and touch scores have separate tables.

If hits feel early or late, open **Options**, choose **Measure sound delay**, and tap with the clicks. **Camera delay** is used only when the browser does not report when a picture was taken.

## Rules

| Input | Perfect | Great | Good |
|---|---:|---:|---:|
| Camera | ±85 ms | ±150 ms | ±220 ms |
| Keyboard | ±45 ms | ±90 ms | ±140 ms |
| Touch | ±55 ms | ±100 ms | ±140 ms |

Perfect earns 1,000 points, Great 700 and Good 400. The combo adds 10 points for each earlier hit in a row, up to 200 a note. Accuracy is the judgment points divided by the maximum. S starts at 95%, A at 88%, B at 75% and C at 60%.

One arrival resolves one note, the closest in time. A camera player who arrives early and waits on the target gets Good at most, and a hand that was already resting there gets nothing. If the shoulders leave the picture for 2.5 seconds the song pauses, then counts back in when they return.

These windows are starting values. They have not been tuned with a real camera.

## Personal music

Choose **My Music**, then add files or a folder. The browser decodes each file on the player's device, reads its title, artist and cover from its tags, estimates the tempo and sections, and builds three charts. Nothing is looked up online. MP3, M4A and WAV work most widely.

On the public site, added songs live in memory. They stay while the player moves between games and are gone when the page is closed or reloaded, along with their covers, charts and scores. Nothing about them is written to browser storage. **Export chart** saves edited notes to a file that can be imported again.

A local build opened on `localhost` or `127.0.0.1` can also remember songs. Song details and charts are kept in that browser's IndexedDB. The audio itself is kept only while **Keep audio files in this browser** is on. Otherwise, add the same file again after a reload and it reconnects to its saved chart. **Delete** removes the song, its audio and its scores.

An automatic chart is a draft. **Edit** has a waveform, tap tempo, half and double tempo, 10 ms offset steps, section editing, excerpts, a click track and note editing. A chart can be marked as reviewed after 20 seconds of listening, and any later change to its notes removes the mark. Exported charts contain times, notes, colors and a file fingerprint. They have no audio, cover, title, artist or file name.

Release builds use Vite's `deployment` mode, which removes the storage code. `scripts/build-release.mjs` fails if it returns. Some song titles have a matching stage, chosen from the title in the player's own file. `.gitignore` covers `/my-music/` and exported chart files. The game has no code that can send a score or file to a server.

Keep recordings outside `public/` and `src/`, because Vite would copy them into a build.

## Stages

There are ten stages, each with its own geometry: Crimson Rose, Chrome Current, Candy Riot, Serpent Neon, Iron Monument, Crystal Arena, Chrome Catwalk, Gold Geometry, Retro Disco and Golden Arches. Every song uses a palette taken from its cover, or the stage's own when there is no cover. Song sections change the camera, lights, screens, crowd and centerpiece. Stage state depends only on song time, so pausing or a slow frame rate cannot shift it. Reduced motion removes camera movement and particles. Without WebGL the game uses a flat backdrop and stays playable.

## Source map

| File in `src/beat/` | Purpose |
|---|---|
| `chart.ts`, `targets.ts`, `session.ts` | Chart generation and checks, target positions, judging and scoring |
| `clock.ts`, `audio.ts` | Song clock mapped to audible output, playback and hit sounds |
| `hands.ts` | Mirroring, smoothing, arrivals and calibration |
| `show.ts`, `field.ts` | Round control and target drawing |
| `stage/` | Section timing, shaders, geometry and quality levels |
| `themes.ts`, `palette.ts`, `covers.tsx` | Stage list, cover colors and stage drawings |
| `library.ts`, `tags.ts`, `analysis.ts`, `worker.ts`, `jobs.ts`, `music.tsx` | Private library, tags, analysis and editor |
| `synth.ts`, `originals.ts`, `tutorial.ts` | Test tracks and warm-up |
| `index.tsx`, `ui.tsx`, `beat.css`, `scores.ts`, `settings.ts` | Screens, local scores and settings |

Outside that folder, `src/camera.ts`, `src/video-frames.ts` and `src/squat.ts` pass along the browser's optional capture time. Detection thresholds did not change.

## Tests

```bash
npx vitest run src/beat
node scripts/beat-strike-smoke.mjs camera
```

The browser script also takes `loss`, `tutorial`, `keyboard`, `rounds`, `music` and `routes`. It needs a running development server, set with `MOTIONLEAGUE_URL`. The camera scenarios use synthetic wrists from `scripts/beat-camera-fixture.mjs`, which says nothing about real camera play.

## Checks still needed by hand

1. **Real camera.** Play each difficulty on Beginner first. Check that left and right match, every target is comfortable to reach, and hits land on the beat. Note any arrivals that were missed.
2. **Listening.** Use speakers and then Bluetooth headphones. Run **Measure sound delay** on each and check that the rings close on the beat.
3. **Personal songs.** Import a song, open **Beat and chart**, listen with clicks at the start, middle and end, and correct the first beat or tempo. Play it once before marking it reviewed.
4. **Devices.** Repeat a round in Safari, Firefox, on a phone and on a tablet.
