# Branches, CI and release controls

- `main` is the stable production branch. A routine push runs verification only.
- `develop` is the validation branch. A verified push can deploy only the isolated Worker and only with its GitHub environment credentials.
- Feature branches and pull requests run CI without deployment credentials. Use `feature/*` or the configured Codex branch prefix.

A meaningful checkpoint includes tests, TypeScript, the applicable release artifact, dependency and secret checks, updated README/status notes and third-party attribution. Push explicitly to the correct branch, compare the remote SHA and check the run and hosted version before reporting success. Never push all local refs. Local archival refs can contain the original private development history.

## GitHub environments

Provision independent Workers-only tokens scoped to the existing Cloudflare account as allowed by Cloudflare's resource controls. Place each token and the existing account ID in its GitHub environment secrets, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Set `SUPABASE_PUBLISHABLE_KEY` for the matching project as an environment variable. Never provide a database password or service-role key to a deploy job.

Limit the `validation` environment to `develop`. Limit `production` to `main` and require owner approval. Keep production credentials and `APPROVED_RELEASE_SHA` unset until the applicable release authorization and physical gates have passed.

## Approved production release

1. Review the scope, physical evidence, existing ranking gates and the current rollback target. A passing CI run alone is insufficient.
2. Merge approved changes to `main` through a verified PR. Create an annotated `vMAJOR.MINOR.PATCH` tag at the approved commit and record release notes in the changelog.
3. The owner sets the production environment's `APPROVED_RELEASE_SHA` to that exact commit, then dispatches Deploy MotionLeague on `main` with that tag. Review the environment prompt before allowing release credentials.
4. The workflow verifies the tag and SHA, builds against the fixed production project, publishes static assets and checks the hosted entrypoint, commit metadata, JS, model and Chrome routes. Record the Worker ID from the run summary and publish a GitHub release for significant milestones.

## Verification and recovery

`/build-info.json` identifies the commit, build environment and timestamp on workflow-built deployments. The current release and preview addresses are listed in the README. The deployment script records the prior single Worker version and rolls back automatically if hosted verification fails. If manual rollback is required, run `npx wrangler@4.173.0 rollback PREVIOUS_VERSION --name EXACT_WORKER` using the prior version from the workflow summary. Verify the target URL and metadata again. These workflows never apply database migrations.

For the pre-automation fallback, see the last known Worker versions in [Implementation status](../IMPLEMENTATION_STATUS.md).

## Synchronize an original development checkpoint

The original workspace is the source of truth. Keep its private Git history
local. After tests, build, privacy and license review, commit the verified work.
Run `bash scripts/sync-publication.sh --check`, review the files and binary
assets, then run `bash scripts/sync-publication.sh --push`. Both invocations
require a clean worktree, Gitleaks and access to the existing GitHub repository.
The script applies the authorized delta to a fresh public checkout and records a
`MotionLeague-Source` trailer linking to the original checkpoint. It excludes
physical operator logs and local reference material. A failed patch or privacy
scan requires a reviewed sanitized delta in the public checkout with the same
trailer convention. Keep the private source history out of the public repository.

Check the GitHub Actions run, the preview build metadata and the reported Worker
version after the push. Each deployment workflow retains the checked release
build for 30 days as an artifact named by environment, commit and run attempt.
A preview job needs the validation environment's
`CLOUDFLARE_API_TOKEN`, existing account ID and Supabase publishable key.
Use a Cloudflare account-owned token with Editor access scoped to the single
existing Worker `motionleague-duel-validation`. In the Cloudflare dashboard,
choose **Specified Workers** to select this scope. Save the token only in the
GitHub `validation` environment. The production workflow uses a separate
environment and approval. See [Cloudflare Workers permissions](https://developers.cloudflare.com/workers/authorization/).

## Latest authorized production release

The six-game public build was deployed directly with Wrangler from the original
checkpoint `b46baec3548b2341eb6d92ee5ef7eeb6a5aad0f0`, whose sanitized
equivalent is [1cc2f63](https://github.com/idklevi/MotionLeague/commit/1cc2f634082b00a95f70c85c3a1b423163516a65).
Production serves Worker version `f8a5035b-0bff-4438-913b-0d7d6a15f23a`.
If rollback is authorized, use
`npx wrangler@4.173.0 rollback 1940ce9e-f8ce-4614-982f-b6d0781327bb --name motionleague`
and confirm that the active version and public smoke checks match the recovered release.
This direct deploy had no GitHub Actions deployment run. Production workflow dispatch
still requires the exact tag and approved SHA on `main`.

## Casual Hall of Fame production promotion

The public leaderboard uses the production Supabase project after migration
`202612110004_casual_leaderboards.sql` and its pending earlier dependencies.
Worker version `c76a476e-3e2f-42f9-a616-e2cb98b76c11` serves the production build.
The previous verified Worker is `f8a5035b-0bff-4438-913b-0d7d6a15f23a`.
A Worker rollback can reuse the additive schema and preserve recorded results.
Verified competitive rules and private matchmaking access remain closed.
