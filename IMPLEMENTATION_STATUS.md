# Implementation status

Current goal: 2 | Awaiting combined physical validation | Scope: proposed A | Productive elapsed: awaiting operator clock | Specification checkpoint: b8e0f96

| Goal | Status | Evidence | Checkpoint |
|---|---|---|---|
| 1 | PARTIAL — stopped by operator; remaining physical validation deferred to Goal 2 | Build and 8 synthetic tests passed; preliminary Mac Chrome GPU observation | a05db5d |
| 2 | PARTIAL | Build and 12 automated tests passed; physical acceptance pending | Goal 2 implementation commit |
| 3–7 | NOT STARTED | — | — |
| E, 8, 9 | OPTIONAL / NOT STARTED | — | — |

## Goal 1 acceptance

| Gate | Result | Evidence |
|---|---|---|
| Scaffold and build | PASS | npm run build, TypeScript and Vite 7.3.8 |
| Synthetic squat/geometry | PASS | npm test, 8/8: degenerate angle, valid cycle with no early/duplicate award, partial, lean, stationary, start at bottom, stale and lost recovery |
| Local page and versioned model available | PASS | Vite on 127.0.0.1:5173, curl page and 200 model response; USB reverse installed for CPH2585 |
| Mac Chrome GPU camera startup | PASS (preliminary) | Operator confirmed live camera and GPU inference in Chrome |
| Mac Chrome CPU fallback, retry and release | NOT TESTED | Requires operator |
| OnePlus Chrome GPU and CPU camera, retry and release | NOT TESTED | Requires operator |
| Per-device side and diagonal: ≥12 unique pose Hz, ≥95% required coverage, ≤250 ms p95 response target | NOT TESTED | UI exposes callback-to-result proxy, not physical motion-to-display latency |
| Per-device ≥4/5 qualifying cycles, zero awards on five negatives and on loss/recovery | NOT TESTED | Requires operator |
| Optional auth, public HTTPS, step/duck | NOT TESTED | Deferred from first pass |

### Preliminary live observation — MacBook Chrome

Operator reported GPU at 640 × 480, 29.9 unique pose Hz, 20.2 ms p95 callback-to-result proxy, and 15.8 ms p95 inference. Coverage was 0.0% with the lower body outside the frame. While seated, tracking loss displayed correctly and the practice count remained 0.

Full-body tracking, squat recognition, CPU fallback, tracking recovery, and OnePlus validation remain NOT TESTED. The seated sample does not establish the supported-framing coverage or movement gates.

Goal 1 enabled the unranked camera probe. MediaPipe Tasks Vision 0.10.17, Google Lite float16 v1, GPU first with automatic or manually forced CPU, main-thread latest distinct frame scheduling. SHA-256: 59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a. Model is fetched locally using README steps. License for public redistribution remains to be verified. No deployment URL. Browser network privacy audit remains untested.

The operator conditionally authorized Goal 2 with the existing camera pipeline and checkpoint preserved. Run the deferred physical acceptance checks in GOALS.md once the complete Squat Challenge is available. Record actual results per device and choose a supported fitness path from that evidence.

## Goal 2 acceptance

| Gate | Result | Evidence |
|---|---|---|
| Production build | PASS | npm run build, TypeScript and Vite 7.3.8 |
| Synthetic repetition logic and round clock | PASS | npm test, 12/12 across squat and round suites |
| Local challenge | Implemented | 3-second countdown, 45-second monotonic round, practice and active scores, tracking feedback, stop, unranked results, replay |
| MacBook and OnePlus physical acceptance | NOT TESTED | Combined Goal 1/2 checks in GOALS.md pending operator |
| Supported camera profile and ranked eligibility | NOT TESTED | Requires physical evidence; challenge is local and unranked |

No physical result was inferred from synthetic cases. Productive elapsed time is awaiting the operator clock. Next human action: run the combined device protocol after opening the challenge. Goal 3 has not started.

### Critical Goal 2 blocker — raw pose output unconfirmed

Operator reports no body tracking with the full body in frame. The reported failure blocks exercise acceptance. Previous inference frequency does not establish that the model returned a pose.

Added a separate `/pose-diagnostic.html` entry point. It imports MediaPipe directly, uses VIDEO mode with distinct video frames and monotonic timestamps as in the official web example, and tests GPU and CPU separately without automatic fallback. It draws normalized landmarks and MediaPipe connections on a source-sized canvas mirrored exactly like the video. Raw visibility is displayed without application thresholds. It counts calls, nonempty pose returns, and full 33-point returns separately and reports initialization/inference errors by stage in the page and console.

Verified: npm run build includes both entry pages; npm test passed 12/12; git diff --check passed; headless Chrome rendered the diagnostic entry; HTTP 200 for diagnostic, model and both WASM variants; USB localhost forwarding restored. Live WASM/delegate initialization, positive raw output, skeleton alignment and physical tracking are NOT TESTED in the diagnostic. No acceptance was inferred from asset delivery.

Next: run GPU and CPU with the same full-body framing and share the status, counters, visible alignment and any Console errors. If either returns a skeleton, isolate the difference from the app before using the exercise. If neither works after bounded debugging, compare the official demo on the same device before evaluating MoveNet Lightning as a separately validated profile.

### Goal 2 integration checkpoint — raw GPU confirmed, challenge retest pending

Operator confirmed the diagnostic GPU skeleton tracked body movements accurately with occasional brief jitter. Reported 640 × 480, 33 image and 33 world landmarks, 2707/2708 pose returns, 117.3 reported inference Hz and an 8.2 ms latest step. The old diagnostic used animation callbacks and changes in the video playback clock, which can advance between presented frames. Its reported rate does not establish camera FPS or unique inference.

Both pages now gate inference on presented frame IDs. The fallback uses the video playback quality frame count and subtracts dropped frames. The challenge reports pose Hz, inference Hz, pose-return count, and squat-joint coverage separately. The cause of the original live challenge failure is not yet proven. The integration previously hid model output behind application checks and could discard a calibration attempt when its initial side lost visibility despite a valid alternate side. The challenge now draws raw detections before exercise checks and can switch sides during calibration when the selected side fails and the other meets the existing confidence gate. After calibration the selected side remains locked. On-screen feedback distinguishes a missing pose, an out-of-frame joint, low visibility, calibration motion and framing changes.

Visual skeleton uses a separate timestamp-aware 30 ms EMA and clears on missing poses or stalled input. Scoring retains its independent 55 ms EMA, confidence gates, rep rules and tracking-loss reset. Camera ownership and MediaPipe Lite are preserved. GPU fallback is driven by inference errors rather than downstream overlay or exercise errors.

Build and 15 automated tests passed, including frame ID deduplication, diagnostic reasons and side selection without lowering confidence. Updated live challenge alignment, readiness, pose Hz, coverage, reps, recovery, replay, CPU and OnePlus checks remain NOT TESTED. Goal 2 stays PARTIAL. Retest the challenge on both devices per GOALS.md, starting with the same Mac GPU framing that produced the live diagnostic result. No Goal 3 work started.
