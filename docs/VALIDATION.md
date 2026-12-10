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
