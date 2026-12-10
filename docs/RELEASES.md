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
