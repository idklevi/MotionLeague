# Goal 7 device validation

One session, two devices. Open [the HTTPS release](https://motionleague.motionleague.workers.dev/) in Chrome on a MacBook and a OnePlus 12R. Use a stable stand, clear space and good light. Stop if movement is uncomfortable. Use **Stop camera** before switching devices, routes or tasks.

## Save evidence without copying numbers

In either arena, enable the camera and wait for calibration. Open **Camera diagnostics** and choose **Measure validation run**. Collect a steady sample in the supported frame for at least 30 seconds, then choose **Save measurement → Copy report**. For a timed sample, start measuring just before the countdown. The report is available on results after finish or Stop. Copy it before leaving the route or starting another measurement. If clipboard access fails, select and copy the text box.

Repeat measurements for separate devices, views and delegates. Keep the steady tracking sample separate from intentional loss/occlusion. Paste reports as text alongside the operator checklist below. The app does not upload these reports. Each summarizes unique inference and pose rate, valid pose rate, time-weighted coverage, frame gaps, p95 inference, and the p95 callback-to-detector **proxy**. The proxy excludes exposure, capture and display latency. It cannot establish motion-to-display latency. If a permitted external high-frame-rate recording is available, measure the physical response separately and identify the method.

## Sequence

1. **Mac Chrome camera and recovery.** Cold load the public URL. Deny once and check the recovery cue, then allow from browser site settings and retry. Verify GPU or identify CPU fallback in diagnostics. Check full body framing, reduced motion, sound off by default, and Stop releasing the browser camera indicator. Repeat once with Force CPU and record boot, calibration and one valid action per branch. Reverse portrait/landscape or switch tabs during a test run and verify it stops, camera releases and no result is ranked. Repeat on OnePlus Chrome with actual public HTTPS.
2. **Squat on each device.** Compare side and diagonal views. After calibration, collect five full qualifying cycles and five negatives per view. Negatives include two shallow dips, an incomplete return, a lean and a stationary hold. In a separate attempt, start at the bottom, try a bounce, then step out of frame mid-cycle and come back standing. No phantom or duplicate reps. Run the 3-second countdown and 45-second challenge, check the score, stop, replay and confirm a fresh result. Record the better supported view and keep evidence for both.
3. **Arcade on each device.** Face forward, calibrate upright in center, and verify mirrored left/right. Use the schedule in [TECHNICAL_SPEC.md](TECHNICAL_SPEC.md#5-exact-arcade-mechanics--obstacle-duel-solo-obstacle-run): step cues begin at 1.5 seconds and impacts start at 3.0 seconds, then repeat every 2.5 seconds. Use repeated 45-second runs to collect at least five qualifying step and five qualifying duck opportunities, including each lane. In separate cue opportunities exercise five step negatives (lean with feet planted, hand-only, stationary, early camping, incomplete step) and five duck negatives (head bob, waist bend, stationary, pre-duck, early return). Leave the frame during a cue and return upright before a later cue. No score during loss or on reacquisition alone. Verify +100 per slot, timer/score bounds, personal best, stop/replay, cue readability and no need to rush missed obstacles.
4. **Sustained and production checks.** Where time permits, collect 10–15 minutes per device with at least three repeated runs per configuration after warmup. Save cold and warm timing, proxy, coverage and any thermal slowdown. In Chrome DevTools Network, preserve logs, inspect requests and WebSocket frames during live tracking, and verify assets and expected Supabase traffic only. No camera images, outgoing media streams or raw coordinates. On Android use Chrome remote inspection from the Mac if available, or mark the network audit NOT TESTED. Verify actual portrait and landscape in the OnePlus browser. Check actual sound, reduced motion, 44px controls, stop and camera permission/release. Rehearse the pitch using the same device and supported view.
5. **Ranking gate.** Send evidence before enabling anything. Enable each category independently only if its required physical gate passes. Then verify one real accepted result persists after reload and updates a second authenticated client without a refresh. If a gate fails, preserve unranked play for that activity. A lab or synthetic score never goes in the public board.

For the fuller squat evaluation, target 40 cases per release plan: 10 qualifying, 5 partial, 5 incomplete returns, 5 unrelated, 5 bad starts, 3 loss, 2 stationary and 5 variant-confusion opportunities. Record TP/FP/FN and negative opportunities, event precision/recall and count error. Keep controlled smoke results distinct from this larger evaluation.

## Acceptance thresholds

| Gate | Fitness | Arcade |
|---|---:|---:|
| Unique pose rate, supported framing | ≥12 Hz | ≥15 Hz |
| Required joint coverage | ≥95% | ≥95% |
| p95 feedback target | ≤250 ms | ≤200 ms |
| Live smoke positives | ≥4/5 squats | ≥4/5 each step and duck |
| Live smoke negatives | 0/5 false awards | 0/5 each step and duck |
| Loss, stale input and recovery | Zero phantom or duplicate scoring | Zero phantom or duplicate scoring |

Mark feedback with proxy-only evidence as **PROXY**, not physical latency PASS. Missing live checks remain **NOT TESTED**. For the fuller movement evaluation, target ≥95% precision, ≥90% recall, ≤5% negative acceptance and zero stationary/duplicate/loss awards.

Copy this checklist for each device/view/delegate:

```text
Device / Chrome version / branch / view / delegate:
Camera startup / denial / retry / stop / background-orientation (PASS/FAIL/NOT TESTED):
Positive accepted / attempted:
False awards / negative opportunities:
Loss and recovery / duplicate score:
Countdown, duration, results, replay and sound:
Physical response measurement or PROXY only:
Network audit and viewport:
Sustained minutes and conditions:
Unusual behavior / what was not tested:
Paste JSON diagnostics:
```

## Private multiplayer in the same session

**Status: NOT TESTED on physical devices.** Run after the solo movement checks with two people, separate Chrome profiles on the MacBook and OnePlus, and the [restricted HTTPS preview](https://motionleague-duel-validation.motionleague.workers.dev/#duel). [Establish the two pilot identities](DUELS.md#establish-the-two-pilot-identities) before the session. Keep both public ranking rules disabled and keep the public solo release on its current Worker.

1. Use the QR/link for Squat Duel and the room code for Obstacle Duel. Check that the two expected names appear, an unauthorized profile cannot enter, and a third allowlisted account cannot occupy either seat. Deny the camera on one device, then allow and retry. Confirm that a player cannot ready without local calibration and that the host cannot start until both are ready.
2. Finish one real 45-second match per activity. Check the countdown and timer side by side. Squat Duel should score only independently qualified reps; Obstacle Duel must show the same 17 cues on both devices and award at most 100 points per slot. Both boards should show the same confirmed scores by player, with complementary victory/defeat or a draw. Note visible start skew, confirmation delay, and any cue or score discrepancies. Use a side-by-side recording only with both players' permission.
3. Rematch and verify both clients reset and confirm readiness again. After the countdown, briefly interrupt only the network while keeping Chrome visible, then restore it before the next scored action. Both boards must recover without replaying points. Repeat with a camera stop and with a backgrounded tab; a stopped camera must release, and an uncertain round must cancel without a winner. Reload after the result to check that the room snapshot reproduces the same result.
4. Check portrait layout, Stop, browser camera indicators and the Network panel on both devices. Inspect RPC bodies and Realtime messages during live play. Only match metadata, readiness, bounded timing and score events should leave the browser. Report PASS, FAIL or NOT TESTED for each activity/device and attach the solo diagnostics separately. Keep private access restricted until reviewed.

Record the device pair, Chrome versions, app version, supported views, actions and confirmed scores, countdown skew, confirmation delay, reconnect behavior, result agreement, rematch, cleanup, live network audit and unresolved observations. Compare measured values with the targets of p95 RPC round trip ≤300 ms, countdown skew ≤150 ms, score confirmation ≤750 ms and snapshot recovery ≤3 seconds. Mark timing NOT TESTED if it cannot be measured.

## Four-activity expansion checklist

Physical status for Jumping Jacks and Rapid Dodge is **NOT TESTED**. Repeat these checks on MacBook Pro M5 Pro Chrome and OnePlus 12R Chrome during the same session as Squat Challenge and Obstacle Run.

- **Jumping Jacks:** Face the camera. Include both shoulders, wrists at their highest position, both hips, knees and ankles. Calibrate upright with arms down and feet close. Try five coordinated complete cycles, including comfortable step-jacks. Separately try arms only, legs only, incomplete opening, incomplete return and stationary open. Leave the frame mid-cycle and recover in neutral. Require at least four accepted full cycles, zero negatives, and no reward for loss, reacquisition or duplicates. Score geometry only. No flight or foot-contact inference.
- **Rapid Dodge:** Face forward with one step of clearance on either side. Calibrate at center and rehearse left, right and duck. The 30-second course has nine impacts at 3, 6, 9, 12, 15, 18, 21, 24 and 27 seconds. Duck cues are fourth and seventh. Check five valid step and five valid duck opportunities over repeated runs. Try stationary, planted lean, hand-only, early camping and interrupted tracking. On another run check five shallow/bending/early/short/stale duck negatives. Require at least four of five per valid action, zero negatives and 100 points maximum per slot with no score during loss. Skip any cue that would require rushing across two lanes.
- **Full rounds:** For each activity, complete a solo round and an allowlisted private match. Check countdown, 30-second deadline for the two new games, result agreement, replay/rematch, Stop, tab switch, permission denial/retry and camera release. In the private match, interrupt and restore the network and check no duplicate or phantom score. Check portrait and landscape separately.
- **Evidence:** Save cold/warm start and GPU/CPU notes, ten to fifteen sustained minutes per device where practical, and the copyable diagnostics report for each activity. Compare sustained unique observations, coverage and p95 feedback to the thresholds above. Arcade needs ≥15 Hz and ≤200 ms p95 physical motion-to-display; fitness needs ≥12 Hz and ≤250 ms. All need ≥95% required joint coverage. Label callback timing **PROXY**. Test five positive and five negative opportunities before enabling any individual leaderboard. Keep ranking off for any missing or failed gate.

### Automated expansion evidence

- [x] PASS: TypeScript/Vite build and 53 tests. Deterministic fixtures covered Jack coordination and endpoint timing, and all nine Rapid Dodge slots at the 900-point ceiling.
- [x] PASS: Local and isolated hosted migration, exact slot schedules, claim authorization, retry deduplication, score finalization, persistence, personal bests, live boards, and cleanup. Four local ranked browser rounds confirmed results in their own categories without changing any hosted ranking gates.
- [x] PASS: Desktop/mobile browser layouts at 320–1440 CSS pixels, all four routes and permission denial, camera initialization failure cleanup, loaded offline play and four full hosted private rounds with reconnect and Stop.
- [x] PASS: Isolated HTTPS preview, real CPU model and WASM with zero camera tracks, and unchanged public Worker and ranking flags. Live physical camera, movement, and device performance remain **NOT TESTED**.

## Consolidated tactical checks

Physical status **NOT TESTED**. Run only after the operator confirms readiness. Complete the solo posture checks on each device first, then full standard private runs for each activity and one full tactical run. Reuse the same stands, lighting, Chrome profiles and space. Recalibrate after switching activity, orientation or framing, and before each fresh private match. Keep the head and raised hands in view. Never use repeated or hurried movements to recover a missed cue.

- Test five deliberate center/overhead holds with sufficient charge and a safe future slot. Require at least four accepted. For five negatives use an ordinary relocation, ordinary duck, one hand up, overhead hold during a cue and overhead hold without charge. Require zero sends. Repeat once with a wrist occluded and once with tracking loss during dwell.
- After an accepted send, check both displays agree on charge and the modified slot, including the full warning before impact. The recipient makes one ordinary side step from center, then returns to center at the next cue. Verify a successful counter adds 150 once, and a deliberately skipped confirmed counter with good tracking adds 50 only to the sender. Check neither player must jump, move across two lanes, or combine a duck and a step.
- Interrupt connectivity ahead of acknowledgement and check the charge refund or a cancelled match. Repeat by stepping out of frame during an incoming cue and confirm no attacker points on uncertainty. Compare both results, then rematch to verify zero charge and no previous reservations.
- Collect per-device pose rate, joint coverage, sustained camera/thermal evidence, p95 physical motion-to-display independently of the in-app proxy, RPC p95, countdown skew, confirmation delay, and reconnect timing. Apply the thresholds above independently for arcade, fitness and multiplayer. Inspect the real network and camera indicators after Stop. Mark missing cases **NOT TESTED**.

### Tactical acceptance checklist

- [x] PASS: authoritative protocol, altered and duplicate retries, timing, charge and gesture negatives on isolated fixtures.
- [x] PASS: full hosted tactical counter success and miss, standard mode regressions, receipt popups, and fixture cleanup checks.
- [x] PASS: production candidate asset and credential scan, dry run, and verified rollback targets. No production deployment or rollback command was run.
- [ ] NOT TESTED: physical acceptance deferred until operator readiness.

### Distance-readable scoring feedback

Mandatory automated acceptance includes one popup per qualifying event across solo and private variants, distinct confirmed tactical awards, pending/reconciliation labels, reduced-motion fallback, reset and reconnect deduplication, and synthetic desktop/mobile capture review. The popup rail is outside the camera framing, course and movement instructions. It shows up to two recent events for 820 ms.

Physical status **NOT TESTED**. At each supported playing distance on the MacBook and OnePlus, ask each player to identify the movement cue, tracking loss, remaining time, score and opponent score without stepping forward. Verify they can see the +100 or +1 REP popup, then identify confirmed counter, attack-bonus and ready feedback in the same tactical drill above. Verify the popup leaves the next cue and body framing clear in portrait and landscape. With sound on at a comfortable volume, distinguish repetition, obstacle, counter, ready, incoming, countdown, finish and record cues. Repeat key visual checks muted and with reduced motion. Note viewing distance, device placement, ambient noise and any missed cues. Keep these observations separate from synthetic screenshots and headless audio scheduling.

## Isolated arcade renderer and reliability retest

**Physical status: NOT TESTED.** Use the [isolated preview](https://motionleague-duel-validation.motionleague.workers.dev/) for the repaired trackers and enhanced renderer. Earlier public-release observations remain evidence for the builds on which they were collected.

1. Start with one side-on or slightly diagonal Squat Challenge practice rep. Record whether body detection stays visible and the count goes from zero to one. Continue with a timed squat, then Rapid Dodge readiness, left/right/duck practice and unranked scoring. Record a movement diagnostics report if readiness or scoring fails. Complete the other live movement checks above during the same session.
2. On each device, repeat the same unranked Obstacle Run course with **Graphics → Lightweight**, then **Graphics → Enhanced** and the same camera delegate, position and lighting. Use the in-app validation report to capture camera resolution, rate, latency proxy, coverage and observed scoring. Note visible animation stutter or delayed cues separately from model metrics. Repeat with **Auto** if either mode stutters.
3. During Enhanced play, hide and show the camera preview once. Confirm the camera-use indicator stays on, the avatar responds to steps and ducks, and a valid action awards points once. On OnePlus, check portrait and landscape. In Tactical Obstacle Duel, verify the incoming obstacle is distinguishable at playing distance and both players see the confirmed result.
4. Record physical evidence in [the validation log](PHYSICAL_VALIDATION_LOG.md) by device, build and graphics setting. Keep art readability, audibility, tracking reliability and physical scoring as separate results.

### Revised isolated build handoff

Use the single [deferred physical acceptance checklist](PHYSICAL_ACCEPTANCE.md) for the remaining operator-only checks. Keep the historical status and evidence above.
