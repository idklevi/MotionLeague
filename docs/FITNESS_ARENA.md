# Fitness Arena play screens

Squat Challenge, Jumping Jacks and Push-up Battle share one play screen, redesigned in December 2026. The movement detectors, their thresholds, round lengths, score categories and leaderboards did not change, so old and new scores can be compared.

## During a round

- The camera picture fills the space between the score and the clock, and stays in the same place from the countdown to the end.
- A bar beside the picture fills as the player moves. The line on it marks the range the detector asks for. The bar and the frame turn green, the marks on the player turn blue and a short tone plays when the player gets there.
- Small glowing marks follow the parts of the body the game is watching: hips and knees for squats, hands and feet for jumping jacks, hands and shoulders for push-ups. They replaced a full skeleton drawing. Tracking does not use them.
- A movement that turns back too early does not count, as before. The game now says why in one or two words, such as "Go lower", "Jump" or "Arms and feet".
- Players with a previous best see how far ahead or behind they are. The browser stores the time of each rep in the best round. Best scores saved before this change have no rep times, so they are raced at an even pace.
- Passing the old best is announced during the round, and "New best!" stays on the result.

The result shows the average time per rep and a chart of when each rep happened. Practice shows a large count and can go straight into a round with the same camera session. Enter starts or repeats a round.

Private duels and Live Rival keep their previous screen.

## Source

| File | Purpose |
|---|---|
| `src/effort.ts` | Reads the detector's own measurements for the bar, the short hints and the stored rep times. It never awards a rep. |
| `src/fitness-view.tsx` | Bar, live panels and rep chart |
| `src/figures.tsx` | The characters on start screens, cards and the PhysTris move guide |
| `src/body-marks.ts` | Marks drawn over the live camera picture |
| `src/fitness.css` | Layouts for desktop, tablet and phones both ways up |
| `src/fitness.tsx` | Camera, round, sound and results |

`node scripts/fitness-smoke.mjs squats|jacks|pushups|practice|failures|leave` runs the browser checks. Set `BROWSER=firefox` to use Firefox. They use synthetic landmarks and are not evidence of real camera play. Keep the computer awake, because delayed frames make the detectors discard reps.

## Characters

The three athletes are the Obstacle Run runner in different outfits, posed for each exercise. `scripts/render-figures.mjs` draws them in headless Chrome and writes the pictures to `src/art/figures`. Each demonstration is a strip of 18 frames, about 200 KB, and loads only on that game's start screen. To change a pose or outfit, start the dev server and run:

```bash
MOTIONLEAGUE_URL=http://127.0.0.1:5173 node scripts/render-figures.mjs
```

Players who ask for reduced motion see the start and end of the movement as one still picture.

## Manual checks still to do

1. In each game, do three full reps. The bar should reach its line at the same moment the movement feels complete, and each rep should count once.
2. Do two half reps. The count should stay the same and a hint should appear.
3. Step out of the picture and back. The score should stay and counting should resume.
4. Finish a round, then play again and beat it. Check the race panel and the "New best!" stamp.
5. Read the score, clock and hint from the distance you play at, on a laptop and a phone.
6. Listen to the tones with sound on. They should not be tiring over a full round.
