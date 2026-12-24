# Obstacle Run course density

Rule version 2 replaces the sparse random spawner with seeded patterns, a separate difficulty for each input, and more scenery close to the track. All figures below come from simulation or headless Chrome. No person has played this version in front of a camera, so whether it feels right remains **NOT TESTED**.

![Before: motion on the top row, keyboard below, at 90, 600 and 1,400 m](media/obstacle-run-density/before-motion-keyboard.jpg)
![After: same inputs, seed, distances and viewport](media/obstacle-run-density/after-motion-keyboard.jpg)

More captures: [canyon, tunnel, park and yard](media/obstacle-run-density/after-biomes-motion.jpg), [city, yard, station and park](media/obstacle-run-density/after-city-yard-station-park.jpg), [night](media/obstacle-run-density/after-night-keyboard.jpg), low-impact portrait [before](media/obstacle-run-density/before-low-impact-portrait.jpg) and [after](media/obstacle-run-density/after-low-impact-portrait.jpg).

## What other runners do

Published figures for commercial games could not be found. Only encyclopedia pages for Subway Surfers, Temple Run 2, Sonic Dash and Minion Rush could be read, and none gives an obstacle rate, gap or speed. No gameplay footage was measured, so this document makes no numerical claim about those games.

The figures here come from the source code of four open projects. Rates marked "derived" are arithmetic on constants in that code.

| Project | Licence | Speed, units/s | Rows per minute, start to peak (derived) | Time between rows (derived) | Lanes blocked |
|---|---|---|---|---|---|
| metro-dash | None | 13 to 36 | 22.9 to about 52 patterns | 2.62 s to about 1.15 s | 1 to 3 |
| markstent/runner | MIT | 20 to 40 | about 32 to 72 | 1.9 s to 0.84 s | Checked so a row can be cleared |
| AmineDehane/subway-surfers | MIT | 15 to 36 | 34.3 to 64.3 | 1.75 s to 0.93 s | 1.77 to 1.89 of 3 on average |
| Unity Trash Dash | None | 5 to 10 | Not computable from the code read | | |

These projects gave us principles only. No code, level, sequence or art was copied, and two of them have no licence that would allow it. The useful ones were:

- Space rows by time, so the gap grows with speed.
- Block one or two lanes in most rows. Most obstacles then shape the route without asking for a move.
- Repeat recent patterns less often, and mirror them.
- Put coins on the safe route.
- Check that every row can be cleared, and add a rest when it cannot.

## Why the old version looked empty

- Camera modes had one stationary hazard every 45 m, in one lane. Motion and low-impact shared the same schedule.
- Keyboard and touch had one pattern every 45 m, usually with most lanes clear.
- Only 5 to 10 obstacles were loaded at once in a street about 200 m long.
- The camera sat low, so one train could hide the rest of the course.
- Nothing stood between the track edge and the buildings.

## How courses are built

`public/sprint/js/course.js` holds 46 patterns, each with a mirrored form where it differs. All 46 suit keyboard and touch. 36 suit the camera modes. Every pattern lists its modes, lane contents, safe route, required moves, level, reaction and recovery time per mode, coins and what may follow it. The same seed and mode always give the same course.

Total obstacles and required moves are set separately. Rows that need a move wait a full beat after the target lane opens. Rows that need nothing sit close together, and extra obstacles pass in unused lanes during a rest. This is how the camera modes became denser with limited extra movement.

| Setting, start to full difficulty | Keyboard | Touch | Motion | Low impact |
|---|---|---|---|---|
| Speed, m/s | 13 to 38 | 12 to 32 | 11 to 20 | 10 to 16 |
| Shortest time between moves, s | 1.0 to 0.62 | 1.15 to 0.74 | 2.7 to 2.1 | 4.2 to 3.6 |
| Shortest time between jumps or ducks, s | 1.6 to 0.62 | 2.0 to 0.8 | 11 to 8 | 18 to 15 |
| Patterns before a recovery section | 6 | 5 | 4 | 3 |
| Most moves in one pattern | 4 | 4 | 2 | 2 |
| Oncoming trains, roof coins, jetpack, sneakers | Yes | Yes | No | No |

Difficulty starts at level 1, reaches level 2 at 260 m and level 3 at 1,100 m. Low-impact keeps its raised-hands substitute for jumping. No detection threshold changed.

Coins follow the safe route, arc over barriers and climb ramps. Tests reject a coin that would lead a player into a solid obstacle.

## Scenery and camera

`course.glb` adds 28 original parts, including a digger, freight cars, a scaffold, cranes, tanks, luggage, vending machines, a gazebo and a rock arch. Each zone has its own obstacles, trackside props and skyline, with a landmark at the entrance. Props outside the track have no collision. Fog and view distance were not used to hide gaps. The camera is higher so the course stays visible above trains.

## Before and after

`node scripts/measure-obstacle-run.mjs <folder> 12` runs the real scripts from each version through the same meter, with 12 seeds per mode. The time windows are 0–30 s, 45–75 s and 120–150 s. A group is a set of obstacles that a player meets together. Obstacles count whether or not they need a move.

| Mode | Version | Obstacles/min: start, middle, late | Groups/min | Average empty gap, s | Longest gap, s | Visible | Lane occupancy, % | Required moves/min |
|---|---|---|---|---|---|---|---|---|
| Keyboard | 1 | 31.8, 37.8, 51.2 | 20.2, 19.8, 27.5 | 1.9, 1.7, 1.2 | 4.4, 4.4, 3.2 | 5.0, 4.9, 4.5 | 10.6, 8.6, 10.9 | 12.4 |
| Keyboard | 2 | 100.3, 120.7, 169.2 | 26.3, 29.7, 29.3 | 0.7, 0.6, 0.5 | 2.6, 1.4, 1.0 | 15.2, 13.5, 11.8 | 18.6, 19.3, 16.9 | 29.9 |
| Touch | 1 | 31.2, 38.7, 52.0 | 19.5, 20.0, 27.7 | 1.9, 1.7, 1.2 | 4.3, 4.3, 3.2 | 5.0, 4.9, 4.6 | 10.5, 8.9, 10.8 | 12.9 |
| Touch | 2 | 89.7, 101.7, 128.7 | 27.0, 29.0, 37.8 | 0.8, 0.7, 0.6 | 2.8, 1.7, 1.2 | 15.0, 13.1, 11.2 | 16.9, 18.5, 17.2 | 22.6 |
| Motion | 1 | 14.0, 18.0, 26.0 | 14.0, 18.0, 26.0 | 3.5, 2.9, 2.0 | 4.8, 3.9, 2.4 | 2.7, 2.8, 2.6 | 3.8, 4.8, 4.6 | 6.5 |
| Motion | 2 | 70.2, 82.3, 99.7 | 24.7, 29.2, 30.0 | 1.0, 0.8, 0.7 | 3.8, 2.3, 1.8 | 13.6, 12.1, 10.4 | 15.2, 14.5, 15.2 | 11.3 |
| Low impact | 1 | 14.0, 18.0, 26.0 | 14.0, 18.0, 26.0 | 3.5, 2.9, 2.0 | 4.8, 3.9, 2.4 | 2.7, 2.8, 2.6 | 3.8, 4.8, 4.6 | 6.5 |
| Low impact | 2 | 53.8, 64.7, 69.5 | 24.5, 30.7, 29.5 | 1.3, 1.1, 0.9 | 4.4, 2.5, 2.5 | 11.8, 11.1, 8.8 | 11.5, 13.0, 10.8 | 7.9 |

Required moves are the fewest a perfect player needs. Real players will move more. Motion now needs 11.3 moves a minute, up from 6.5, and most are single side steps. The larger sample below puts forced jumps and ducks at about 2 a minute in motion and 1.3 in low impact. Whether that pace is comfortable for a full session needs people.

## Fairness checks

`scripts/check-obstacle-courses.mjs` searches each course for a route within the mode's limits, including settling time and input delay. The solver works from obstacle bounds and never reads the generator's intended route.

| Mode | Courses, 3 km each | Obstacles | Blocked courses | Required moves/min | Forced jumps and ducks/min |
|---|---|---|---|---|---|
| Keyboard | 600 | 196,851 | 0 | 29.0 | 6.8 |
| Touch | 600 | 193,197 | 0 | 24.6 | 5.8 |
| Motion | 600 | 173,679 | 0 | 12.2 | 2.0 |
| Low impact | 600 | 158,486 | 0 | 8.2 | 1.3 |

An earlier 12,000-course run, before the extra side obstacles were added, also found none blocked. On the old spawner the same solver found no route in 1 of 12 keyboard courses and 1 of 12 touch courses.

`src/sprint/course.test.mjs` also checks:

- the solver itself, using courses that cannot be cleared
- spacing, overlaps, coin placement, repetition and pattern data
- the shipped physics and collisions, with a scripted player that follows the on-screen cues for 90 seconds
- that a player who does nothing always crashes

The scripted player answers 0.35–0.8 s late in motion and 0.4–0.85 s late in low impact. It exposed a real fault: jump cues appeared too early, so a quick jump could land on the barrier. Cue timing is now set per mode.

These checks show that a course can be cleared under stated assumptions. They do not show that a person can do it with a camera.

## Performance

Headless Chrome, Apple M5 Pro, ANGLE Metal, same seed, stage and viewport. Frame limits were turned off for frame spacing, 50 frames per sample. Each cell gives the values at 40 m and 300 m.

| View | Version | Draw calls | Triangles | Obstacles loaded | Frame spacing, median ms | p95 ms |
|---|---|---|---|---|---|---|
| Keyboard, 1280×720 High | 1 | 87, 97 | 364k, 328k | 7, 7 | 1.9, 2.2 | 2.6, 3.3 |
| Keyboard, 1280×720 High | 2 | 66, 67 | 539k, 478k | 32, 35 | 0.5, 2.0 | 2.6, 2.8 |
| Motion, 1280×720 High | 1 | 82, 64 | 378k, 312k | 6, 5 | 1.7, 1.9 | 2.7, 2.7 |
| Motion, 1280×720 High | 2 | 62, 64 | 502k, 470k | 28, 34 | 1.8, 2.0 | 2.7, 2.8 |
| Motion, 390×844 Reduced 3D | 1 | 87, 60 | 280k, 193k | 11, 5 | 2.1, 1.9 | 2.6, 2.7 |
| Motion, 390×844 Reduced 3D | 2 | 62, 61 | 379k, 336k | 28, 34 | 0.8, 1.9 | 2.8, 2.6 |

With the normal frame limit, both versions had a 16.6–16.8 ms median. Median spacing without a limit varies between runs, so small differences mean little. The runner was ready in about 0.3–0.5 s from a local server in most runs, and 0.9 s when several browsers ran together.

Coins and contact shadows are drawn in one call each. Before garbage collection the heap was 8–42 MB higher than version 1. After collection it held 5.9 MB at 100 m and 6.8 MB at 9 km. Textures level off at 17 over 14 restarts.

Triangle counts rose by about 35 to 75 percent, and `course.glb` adds 0.9 MB to the download. No phone, integrated GPU, Safari or Firefox has been measured. A sample with the camera model running at the same time was not taken for this version.

## Scores

Version 2 scores use `casual-runner-standard-<input>-v2`, and local bests use `ss_highscore_v2_<input>`. Version 1 boards and saved bests stay as they were and are never mixed in.

`supabase/migrations/202612230001_runner_v2.sql` adds the four rules. It has **not** been applied or run against any database. Until it is applied, runs still finish and save on the device, and the result says that the online leaderboard was not available.
