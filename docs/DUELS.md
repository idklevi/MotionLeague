# Private duel validation

Squat Duel and Obstacle Duel share the existing camera and scoring detectors. Participants accept a server-scheduled countdown after independent calibration. Supabase stores confirmed event points and determines the result transactionally. Realtime signals trigger authoritative snapshot reads, with a two-second polling fallback. A short network interruption can recover in the same tab. If a reload or interruption prevents a synchronized start or confirmation, cancel and rematch. Stopping the camera cancels the match. The client requires 95% tracking coverage and gaps no longer than 500 ms for a completed result. These checks validate the scoring protocol. They cannot prove physical movement.

## Isolated local preview

Start the repository's local Supabase stack and apply pending migrations with `supabase migration up --local`. Use its loopback API URL and publishable key as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Start Vite with `VITE_PRIVATE_DUEL_VALIDATION=true npm run dev -- --port 5175`. In each Chrome profile, save a name under **Rankings** to create its own anonymous user and profile. Identify the two test profiles in the isolated database, then add their Auth UUIDs to `public.duel_access`:

```sql
insert into public.duel_access(player_id)
values ('<first test auth UUID>'), ('<second test auth UUID>')
on conflict do nothing;
```

Open `http://127.0.0.1:5175/#duel`. Enter by code or send the host's link/QR to the second allowlisted account. Neither the URL nor the room code replaces the database allowlist. Keep test scores out of public rankings.

With a running local stack and Chrome installed, set `MOTIONLEAGUE_TEST_PUBLISHABLE_KEY` to the same local publishable key and run `node scripts/test-duels.mjs` and `node scripts/duel-browser-smoke.mjs`. Set `MOTIONLEAGUE_DUEL_ARCADE=1` for the Obstacle Duel browser test. These scripts use disposable local identities. Set `MOTIONLEAGUE_SCREENSHOTS` to save labelled browser-fixture captures.

## Two-device HTTPS preview

The validation preview uses the separate Supabase project `phhcivdjmseoelsjsfzl` in Mumbai and a dedicated Cloudflare Worker. The page is reachable over HTTPS. Creating, joining and observing a match requires an allowlisted Auth identity, and room data is restricted to members. The ordinary release build forces the duel flag off.

### Establish the two pilot identities

1. On each device, open [validation Rankings](https://motionleague-duel-validation.motionleague.workers.dev/#rankings) in the Chrome profile that will be used for play. Save two distinct, previously unused display names. Keep those same profiles and their site data.
2. In the [validation project SQL editor](https://supabase.com/dashboard/project/phhcivdjmseoelsjsfzl/sql/new), find the two profile rows by their exact names and creation time. Insert the two confirmed `player_id` values into `public.duel_access` using the SQL above. If a name has more than one candidate, verify the intended row or choose a fresh name before granting access. A display name on its own grants no access.
3. Open or reload the [private duel lobby](https://motionleague-duel-validation.motionleague.workers.dev/#duel) on each device. The host chooses a game and creates a room. The second allowlisted player uses its QR/link or enters the room code. Follow the [consolidated device plan](VALIDATION.md#private-multiplayer-in-the-same-session) when the physical session begins.

Use this read-only lookup for step 2:

```sql
select player_id, display_name, created_at
from public.player_profiles
where display_name in ('<Mac display name>', '<OnePlus display name>')
order by created_at desc;
```

The hosted test commands use disposable fixture accounts and clean them up. Set `MOTIONLEAGUE_HOSTED_DUEL=1` and `MOTIONLEAGUE_TEST_PUBLISHABLE_KEY` to the validation project's publishable key. Run `node scripts/test-duels.mjs` and `node scripts/duel-browser-smoke.mjs`; rerun the browser command with `MOTIONLEAGUE_DUEL_ARCADE=1` for Obstacle Duel. The browser script verifies the deployed camera chunk matches the local build and replaces camera methods only inside its test browser. No fixture is served by the preview.

Admin queries and deployments are documented in [DEPLOYMENT.md](DEPLOYMENT.md#goal-8-private-validation-preview).

The validation lobby offers Squat Duel, Obstacle Duel, Jumping Jacks Duel and Rapid Dodge Duel. The last two have 30-second rounds. For repeatable browser tests, set `MOTIONLEAGUE_DUEL_ACTIVITY` to `squat`, `obstacle`, `jacks` or `rapid`. Add `MOTIONLEAGUE_TEST_SOLO=1` only on loopback Supabase to exercise automatic ranked confirmation, a separate browser's live leaderboard and saved history. The solo browser harness temporarily enables the selected local category and restores it in cleanup. All normal hosted categories stay disabled.

## Tactical Obstacle Duel

Choose **Tactical Obstacle Duel** in the allowlisted lobby. Standard **Obstacle Duel** and the other three synchronized modes have their original rules. All remain private and unranked.

Start at center. Clear ordinary obstacles for one charge each, up to six. Between cues, return to center, lower both hands, then hold both overhead for a moment. A send costs three charge when a safe future slot is available. The recipient follows the **Counter** cue using the same step as practice. Clearing a counter earns 150 instead of 100; missing it with verified delivery and fresh tracking earns the sender 50. A cancelled delivery can refund charge or cancel the match. There is no penalty for an uncertain counter. If the venue connection is inconsistent, use the standard synchronized mode.

Run `MOTIONLEAGUE_DUEL_ACTIVITY=tactical node scripts/duel-browser-smoke.mjs` and `node scripts/test-tactical.mjs` with the same local or pinned hosted validation settings. Hosted fixtures use disposable identities.
