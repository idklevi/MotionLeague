# MotionLeague demo

Open [MotionLeague](https://motionleague.motionleague.workers.dev/) and prewarm the model on the device and camera view that passed testing. Bring the Mac and OnePlus. Keep Fitness Arena first.

## 60-second pitch

“Your browser already has a game controller: your camera. MotionLeague turns a squat into a challenge and a side step into an arcade dodge. Fitness Arena looks for a complete squat cycle. Here’s a partial attempt: no point. Here’s a qualifying cycle: one rep. Motion Arcade puts the same camera engine behind a three-lane course, with steps and ducks cued before each obstacle. Processing happens in the browser. The competition service checks timed score events and prevents duplicate awards, but it cannot prove a person moved. Each game has its own rules and rankings stay off until that game passes device testing. The goal is simple: give people a reason to move for the next 45 seconds.”

## 3-minute demo

| Time | Action |
|---|---|
| 0:00–0:25 | Open the yellow landing. Explain Fitness first and the camera-on-purpose setup. |
| 0:25–0:55 | Show one partial squat that earns zero, then one qualifying return that earns a rep. Show the tracking cue and Stop. |
| 0:55–1:55 | Switch to Motion Arcade. Face front, calibrate, start an unranked run and show the first three lane cues and an overhead duck. Point out +100 and the miss feedback. Let the run finish if the clock allows. |
| 1:55–2:25 | Show results, replay and the category board. If the relevant category passed and is enabled, show a genuine accepted score on the second device. Otherwise say rankings are intentionally disabled pending physical acceptance. |
| 2:25–3:00 | Explain the architecture, limits, and why a camera-free pause matters. |

## 20-second emergency demo

Open Fitness Arena, show camera calibration and one qualifying practice rep if live capture works. Otherwise show the real deployed landing and explain the two games. Any prerecorded footage must be genuine and labelled as earlier footage. Use only actual saved scores.

## Architecture and judge answers

- **How does input work?** Chrome delivers fresh frames to MediaPipe Lite. Local calibration and two separate movement detectors process timestamped landmarks. Canvas renders independently of inference. Squats require a full cycle. Arcade steps require ankle relocation as well as hip displacement, and ducks require coordinated lowering.
- **Can people cheat?** Yes. A hostile client can fabricate plausible events, replay footage or collude. RLS protects ownership, RPCs validate windows, accepted event IDs and indices prevent duplicates, and the database derives confirmed totals. There is no cryptographic proof of physical movement.
- **What does the network receive?** Assets and online account/competition requests. The game sends timed score events and bounded summaries when ranking is enabled. The app does not intentionally upload camera frames or landmark arrays. Report the scope of any network audit honestly.
- **What is different?** One browser experience supports both an exercise with strict full-cycle validation and a spatial arcade game. Both have reproducible rules, unranked play and explicit tracking-loss behavior.
- **What devices work?** Name only device, view, and delegate combinations that passed. Proxy timing is not physical response latency. Model confidence can vary with lighting, camera angle, occlusion, and mobility.
- **Is it medical or form coaching?** No. It applies observable game thresholds and does not assess joint loads, health, or injury risk.

## If the venue connection or camera fails

If the model already loaded and the tab still works, stay in the warm tab and play unranked. An offline reload is unverified. On the Mac use the local dev preview with pinned assets when available. No public ranking in the offline demo. If permission fails, stop other camera apps, allow this site in Chrome, and retry. If capture still fails, switch to an actually validated device or use labelled genuine earlier footage. Do not ask judges to exercise or handle the failure themselves.

## Four-activity candidate presentation

**30-second pitch.** MotionLeague turns a camera into a controller. Choose short squat or jumping-jack challenges, or step and duck through two arcade courses. Private rooms run shared countdowns with confirmed scores. Tactical Obstacle Duel adds a later, clearly warned side-step reversal earned by clearing obstacles. Pose inference stays in the browser, and private access and public ranking gates remain in place pending physical validation.

**60-second demonstration.** Open the isolated preview and show both catalogues. Show camera permission, framing and the practice cue without claiming untested device performance. Show the private mode chooser and explain that standard scoring and tactical play use separate rooms. Point out the charge indicator, delayed side-step replacement and committed result using a labelled synthetic run or captures from automated validation. Close with the physical test gates.

**Three-minute demonstration.** Spend the first minute on the four solo choices, local bests and Hall of Fame labels. Spend the second on two independent profiles joining by invite, both confirming ready, a shared countdown and confirmed scores. Spend the third on the tactical lifecycle, one safe side-step reversal, result/rematch, and the privacy boundary. Use labelled fixture evidence until operator-assisted checks are available.

**Judge questions.** Can the server prove a squat? It checks identity, timing, event order, deduplication and score rules. Physical accuracy is tested separately. Can a player send arbitrary moves? The server only switches the side of designated center–side–center steps. What happens during poor connectivity? Loaded solo practice works offline, and uncertain private results can cancel. If camera setup fails, check browser permissions and try CPU mode. If tactical delivery fails, use standard private play or show labelled evidence. If the network is unavailable before startup, use a previously loaded local practice route and the saved screenshots.
