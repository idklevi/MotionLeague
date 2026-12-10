# MotionLeague — durable agent instructions

## Authority and conflicts
- Current explicit user direction comes first. Respect event rules and do not start until authorized.
- `PLAN.md` governs fitness-first order, scope, priorities, cutoffs and failure policy. `DESIGN.md` governs all UI/UX and visual decisions, superseding the old dark sports theme in technical spec §7. `GOALS.md` scopes the currently authorized goal. `docs/TECHNICAL_SPEC.md` is authoritative for exact game mechanics, algorithms, thresholds, shared architecture, security, protocol and test criteria unless explicitly overridden by PLAN or DESIGN. Its §§1,12,13 contain historical arcade-first order/fallback/demo guidance: use PLAN instead. Do not run that file as another goal.
- Read `IMPLEMENTATION_STATUS.md` before each goal; keep it current. Inspect the supplied JPEG before UI work. Do not treat an old research ranking as a new implementation requirement.

## Nonnegotiable constraints
- Build Fitness Arena first (squat local game, UI, confirmed scores/leaderboard), then Motion Arcade. Do not implement arcade while early fitness goals remain active. Optional exercise only with explicit budget approval. No mandatory extra exercises, no custom training, no random matchmaking/Elo, no native app. Do not add extra engine/framework without proven blocker.
- React + TypeScript + Vite; Canvas 2D, MediaPipe Pose Landmarker Lite GPU then tested CPU fallback; one camera owner and shared timestamped observations, independent detectors and game rules; Supabase Auth/Postgres/Realtime and Cloudflare HTTPS static hosting. Reuse compatible model, not stale calibration; no raw camera or continuous landmarks to server. Never request microphone.
- Keep physical validation distinct from synthetic checks. No fake camera readings, players, scores, deployed URLs or performance claims. No rank for offline practice, invalid runs or keyboard debug. Server validates protocol, not proof of actual body movement. No medical advice or form-certification claims. Require live tests with human assistance; if unavailable label NOT TESTED.
- Use trusted scoring operations, RLS, idempotent requests, canonical category/rule versions, no secrets in frontend. No paid actions without permission, no destructive/unrelated changes. Real client-side camera permission and clean shutdown; prevent stale callbacks. No score on tracking loss.
- Reference image is for visual study only. Create original SVG/CSS illustrations; no screenshot as background, no copying game art, brand logos, unrelated mockup collage or unlicensed assets. Reference folder not in public output.
- Prefer small, auditable vertical slices. Keep a stable checkpoint; verify build and targeted tests after each meaningful change. On failure, make bounded fixes, then mark PARTIAL/FAIL/BLOCKED, preserve working functionality. Never advance automatically. User controls wall clock. Final 80 min reserved for QA/demo.

## Validation workflow
- Run automated checks, deterministic landmark fixtures, and headless browser checks independently whenever practical. Synthetic and headless results never satisfy physical gates.
- Consolidate outstanding live device tests into one Goal 7 session. Mark deferred cases NOT TESTED and keep unvalidated activities unranked. Interrupt the operator only for a critical blocker that cannot be resolved independently. This timing supersedes earlier per-goal live testing instructions.

## Reporting contract
At the end of each goal, record actual commands/results, enabled feature flags, PASS/FAIL/NOT TESTED acceptance matrix, physical tests vs synthetic, elapsed time (ask if unknown), changes/decisions, blockers, next human action, Git commit or equivalent rollback point. Explicitly note what was not delivered. Stop; wait for next goal. No claims of complete Scope A until all P0 gates pass.


## Communication and token efficiency

Use Caveman-style concise communication throughout development.

- No unnecessary introductions, filler, repeated explanations or summaries.
    
- Prefer execution over narration.
    
- Read only relevant research files when needed.
    
- Avoid repeatedly loading unchanged specifications.
    
- Report progress using concise technical language.
    
- Reuse existing components instead of unnecessarily rewriting them.
    
- Preserve context through IMPLEMENTATION_STATUS.md and Git checkpoints.
    

Use normal, precise technical language for:

- Source code and comments.
    
- Database migrations and security policies.
    
- Exercise detection algorithms.
    
- Test results and failure explanations.
    
- Critical architectural decisions.
    
- User-facing interface text.
    
- Documentation and accessibility instructions.
    

Never reduce implementation quality, reasoning depth, test coverage or security validation to save tokens.

Caveman communication applies to conversational output, not implementation completeness.

After each goal, report only:

1. Status: PASS / PARTIAL / BLOCKED.
    
2. Implemented features.
    
3. Tests and actual results.
    
4. Remaining blockers.
    
5. Git checkpoint.
    
6. Next recommended goal.
    

Never automatically begin the next goal.
## Version control and releases

- Inspect Git status, active branch, upstream and pending changes before editing. Preserve unrelated work and existing design, gameplay and scope.
- Keep the README, implementation log and attribution accurate. Check reuse rights, secrets, private operator data and release artifacts before publication.
- For each verified implementation milestone run applicable tests, TypeScript, security checks and release build. Commit with a meaningful message. In the original development worktree, run `bash scripts/sync-publication.sh --check`, inspect the staged summary, then run `bash scripts/sync-publication.sh --push` without waiting for a separate push request. Use the sanitized fast-forward publication path for documentation changes too. Verify the remote SHA and GitHub Actions result. Report the public commit URL, preview URL and actual deploy status.
- Develop against `develop` or a scoped feature branch. Merge verified development work to `develop` for automated isolated deployment and verify hosted metadata, Smoke and Worker version. Preserve unpublished private evidence locally. Never push all refs.
- Keep `main` stable. Production requires reviewed acceptance, exact approved SHA and tag, and protected environment authorization. Preserve prior Worker versions for rollback. Do not apply production database changes automatically or enable unvalidated rankings or restricted multiplayer features.
- Record real and synthetic evidence separately and never fabricate validation. Follow [release and rollback procedures](docs/RELEASES.md).
