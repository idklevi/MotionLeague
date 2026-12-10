# MotionLeague deployment

Current release: [MotionLeague](https://motionleague.motionleague.workers.dev/). Cloudflare version `1fcb09b7-4aa5-4045-860b-847ad86e9660` (Goal 7 QA). Previous verified rollback version: `936da193-3ba7-4455-bba6-11ed1531ac12` at Git `63a06b8`. Hosted Supabase project `htmrjajuuucilfnhshkb` is in Mumbai. Both production ranking categories remain disabled.

## Prerequisites

Use an authorized Cloudflare account and a Supabase Free organization with capacity for the project. Select South Asia (Mumbai, `ap-south-1`) if available. A hosted test project used for fixture writes must be isolated from the public app. Keep both game rules disabled until the Goal 7 physical gate is recorded.

- [Supabase project regions](https://supabase.com/docs/guides/platform/regions)
- [Supabase plans and organization billing](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [Cloudflare Workers Static Assets pricing and limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

## Supabase

1. Authenticate through the official Supabase CLI or dashboard. List accessible projects and confirm the intended Free project reference and region.
2. Link that reference with `npx supabase@3.6.0 link --project-ref <ref>`. Review `npx supabase@3.6.0 db push --linked --dry-run`, then apply with `npx supabase@3.6.0 db push --linked`.
3. Enable anonymous sign-ins in the project Auth settings. Set the Auth Site URL to the verified Worker origin. Leave existing signup rate limits in place unless a measured venue test requires a change. Migrations add the sanitized ranking projection to the Realtime publication. Confirm it is active.
4. Inspect the actual database. The two production categories must remain disabled. Run the fixture integration against an isolated local or hosted test project. Remove the test category and identities before using that project publicly. In the deployed project verify public category queries, anonymous identity persistence after reload, owner-only profile reads and denied direct score writes.

Use only the browser publishable key and project HTTPS URL in `.env.deployment.local`. The file is ignored. Database passwords, access tokens and secret/service-role keys belong in the operator's authenticated CLI or secret manager. The secret must never be prefixed with `VITE_`.

## Cloudflare

The model is Google's Lite float16 v1 bundle. Its SHA-256 matches the artifact documented in the [model card](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite). Google's original BlazePose GHUM model card states Apache License 2.0. The release includes the full Apache license and third-party notices and copies the pinned WASM files without modification.

After the model fetch in README:

```sh
npm ci
npm test
npm run build:release
npx wrangler@4.173.0 deploy --dry-run
npx wrangler@4.173.0 deploy
```

Use the exact `workers.dev` URL printed at deployment time. The Wrangler configuration serves only Static Assets from `dist-release/` with SPA fallback. There is no Worker script. The release builder requires a hosted HTTPS Supabase URL and public key and explicitly copies the model and four runtime files. It rejects unexpected files, oversized files, localhost backend configuration, secret-key values, and synthetic fixtures. The dev-only raw diagnostic is not built into the release.

Offline preview builds use `npm run build:release -- --offline-preview` and write to `dist-preview/`, outside the normal Wrangler deploy directory. To validate that artifact locally, run `npx wrangler@4.173.0 dev --assets ./dist-preview --ip 127.0.0.1 --port 8787 --local-protocol https`. The temporary account attempted during Goal 6 enforced a 5 MiB per-file upload limit and rejected the Lite model. Use an authenticated Workers account for the release. The documented standard Static Assets limit is 25 MiB per file.

## Verification and rollback

- Verify the public HTTPS response and direct navigation fallback, then check the model URL returns binary data and both runtime binaries return `application/wasm`. Verify the model SHA-256 and compare the served CSS/JS hashes to the build. The HTML revalidates; content-hashed assets and pinned model/runtime assets are immutable. Offline reload remains unverified without a dedicated cache test.
- Verify browser navigation, anonymous profile persistence, permissions and responsive layouts. Run the headless audit with `MOTIONLEAGUE_URL=<verified-origin> MOTIONLEAGUE_SUPABASE_ORIGIN=<hosted-project-origin> MOTIONLEAGUE_RELEASE=1 MOTIONLEAGUE_CONNECTED=1 node scripts/squat-browser-smoke.mjs`. Set `MOTIONLEAGUE_MODEL_BOOT=1` to check CPU initialization with no camera tracks. This does not verify physical capture or movement.
- The generated CSP permits connections only to the app and the exact hosted Supabase HTTPS/WSS origin. Camera is same-origin; microphone and geolocation are disabled. Inspect production requests while a real camera is running during Goal 7 before claiming a live network privacy pass. Score requests should carry timing/event receipts and summary values only.
- Record the Cloudflare deployment version and Git checkpoint. For an app regression, use `npx wrangler@4.173.0 deployments list` then roll back to the last verified Worker version with `npx wrangler@4.173.0 rollback <version-id>`. Re-run browser and asset checks. Static rollback does not change PostgreSQL. Disable affected rules if needed and use a forward corrective migration for the database; preserve confirmed results.

The hosted preflight script, `node scripts/test-hosted-supabase.mjs`, requires an authorized CLI and the ignored deployment public settings. It rolls back its scoring test and removes temporary Auth identities and its separately protected Realtime probe table. Run it with authorization to write those isolated fixtures.


## Goal 8 private validation preview

- Preview Worker `motionleague-duel-validation`, version `891e0455-4916-4bde-a99a-2289bfd58646`. [Restricted duel lobby](https://motionleague-duel-validation.motionleague.workers.dev/#duel)
- Separate Free Supabase project `phhcivdjmseoelsjsfzl` in Mumbai. Migrations `202612100001`–`202612100003` are applied. Anonymous Auth uses the preview origin. Realtime match signals require room membership and allowlisting. Both rules stay disabled for rankings.
- The public solo Worker stays on `1fcb09b7-4aa5-4045-860b-847ad86e9660` at Git `3978234`. The existing production database remains separate.

To rebuild, set `VITE_SUPABASE_URL=https://phhcivdjmseoelsjsfzl.supabase.co` and set `VITE_SUPABASE_PUBLISHABLE_KEY` to the validation project's publishable key in the build shell. Then run:

```sh
npm run build:release -- --private-validation
npx wrangler@4.173.0 deploy --name motionleague-duel-validation --assets ./dist-private-validation --dry-run
npx wrangler@4.173.0 deploy --name motionleague-duel-validation --assets ./dist-private-validation
```

Always specify both the preview Worker name and the private build directory. The default Wrangler target is the public solo site. To roll back a later private release, use `npx wrangler@4.173.0 rollback <verified-preview-version> --name motionleague-duel-validation`. To revoke play immediately, remove only the intended pilot rows from `public.duel_access` in the isolated project. That also revokes those users' match RPC access and Realtime reads. Database migrations remain in place on Worker rollback.

See [pilot enrollment](DUELS.md#establish-the-two-pilot-identities) for the operator workflow.

### Four-activity validation update

The same allowlisted preview now serves Worker version `2f928ee5-dedd-46f3-8e43-4ba6d7e0ebd2`. Migration `202612100004` was applied only to its isolated Supabase project. It seeds disabled `jumping-jacks-v1` and `rapid-dodge-v1` categories, fixes the nine Rapid Dodge cue/impact rows, and permits those rules in private rooms. Existing pilot allowlist access carries over on the same origin. Roll back the preview Worker to `891e0455-4916-4bde-a99a-2289bfd58646` if needed. The additive database migration can remain on rollback. The production Worker and database were excluded.

## Tactical release candidate and rollback

The isolated preview serves candidate Worker version `ed52944a-63bf-4354-8d50-33a8d451f68c`. Roll back that Worker to `2f928ee5-dedd-46f3-8e43-4ba6d7e0ebd2` if the tactical preview needs to be withdrawn. Migration `202612100005` adds a private schedule, charge ledger fields, member-scoped attack RPC behavior and restrictive table/index constraints. The previous preview and its standard match protocol remain compatible with the additive schema. Preserve room and score evidence and correct database behavior with a forward migration if needed.

Production candidate files are built in `dist-release` with private UI disabled. Artifact hashing, pinned model/WASM paths, exact HTTPS/WSS CSP and camera-only permissions are built in. No production publish or migration is authorized until physical acceptance and separate operator approval.

After that approval:

1. Record the current production Worker and database migration versions and verify the intended production Supabase reference. Back up schema and confirm the migration diff contains the expected pending files only. Do not use the validation project credentials.
2. Run `npx supabase@3.6.0 db push --remote=htmrjajuuucilfnhshkb --skip-vault --dry-run`. Review pending migrations and ensure all competition rules are disabled and the production private allowlist remains empty. Apply only the separately authorized migration set.
3. Run `npm run build:release` with the production URL and public key, then `npx wrangler@4.173.0 deploy --dry-run`. Verify the public build has no camera diagnostics, fixture controls, test bindings, or elevated keys. Deploy to the production Worker only after explicit approval.
4. Check public HTML and SPA fallback, all four routes, model hash and both WASM MIME types, permission denial, gallery and Hall of Fame states, expected network origins and empty/disabled boards. Record the deployed version and keep a result fixture out of production.
5. Roll back the public Worker to `1fcb09b7-4aa5-4045-860b-847ad86e9660` if a regression is verified. Keep ranking and private access gates closed during recovery. Verify the public URL again. Static rollback does not roll back SQL.

Release notes: four solo activities, cleaner Hall of Fame distinction between local and online records, and an allowlisted tactical variant alongside standard synchronized matches. Supported movement profiles and deferred physical checks are in [VALIDATION.md](VALIDATION.md).

### Isolated navigation, audio and Live Rival pilot

Apply migration `202612110001` only to the explicitly named isolated project `phhcivdjmseoelsjsfzl`. Review a dry run before applying. Build with `MOTIONLEAGUE_LIVE_RIVAL_PREVIEW=1 npm run build:release -- --private-validation` and deploy only to Worker `motionleague-duel-validation`. Without the flag the pilot UI is unavailable. Live Rival is invite-only and has no relay or stranger matching. Production authorization and physical acceptance are tracked separately. See [Live Rival](LIVE_RIVAL.md) and [audio](AUDIO.md).

## PhysTris release

The authorized public release serves solo PhysTris at [MotionLeague](https://motionleague.motionleague.workers.dev/#phystris), version `1940ce9e-f8ce-4614-982f-b6d0781327bb`. No production database migration ran. Ranked rules remain disabled and the public build does not enable private mode routes.

Private PhysTris runs on the [isolated validation Worker](https://motionleague-duel-validation.motionleague.workers.dev/#phystris), version `3564f959-6eb9-4db3-87b8-99ac9cd7c773`. Migration `202612110002` was applied only to Supabase project `phhcivdjmseoelsjsfzl`. Existing pilot access is reused. The room protocol is unranked.

Rollback the public Worker to `1fcb09b7-4aa5-4045-860b-847ad86e9660` for the pre-PhysTris production release. Roll back the isolated Worker to `8a3f4038-9e0c-4a5c-8ca6-a32c59daec50` to restore the first PhysTris pilot build. The additive isolated migration can remain on Worker rollback. For a source rollback reference, use `ba58eb9`. The independent standalone site stays available.
