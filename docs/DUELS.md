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

For the consolidated physical session, apply the migrations to an isolated hosted Supabase test project with anonymous Auth enabled. Use only its HTTPS project URL and publishable key to build:

```sh
npm run build:release -- --private-validation
```

Serve `dist-private-validation` on a separate HTTPS preview, honoring its generated `_headers` and SPA fallback. Leave the public Worker and production database on the solo release. Create and allowlist the two pilot accounts in the test project. Keep the preview URL within the test group. The ordinary release command forces the duel flag off, even if the environment sets it. See [the consolidated device plan](VALIDATION.md#private-multiplayer-in-the-same-session) for acceptance.
