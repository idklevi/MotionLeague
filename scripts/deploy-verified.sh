#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  validation) worker=motionleague-duel-validation; output=dist-private-validation; ref=phhcivdjmseoelsjsfzl ;;
  production) worker=motionleague; output=dist-release; ref=htmrjajuuucilfnhshkb ;;
  *) exit 2 ;;
esac

: "${CLOUDFLARE_API_TOKEN:?Install the scoped Workers deploy token in the GitHub environment}"
: "${CLOUDFLARE_ACCOUNT_ID:?Configure the existing Cloudflare account ID in the GitHub environment}"
: "${GITHUB_SHA:?Expected deployment commit is required}"
test "$VITE_SUPABASE_URL" = "https://$ref.supabase.co"
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
test "$(node -p "require('./$output/build-info.json').commit")" = "$GITHUB_SHA"

url="https://$worker.motionleague.workers.dev"
wrangler=(npx --yes wrangler@4.173.0)
tracking_version() {
  "${wrangler[@]}" deployments list --name "$worker" --json |
    node --input-type=module -e 'import {readFileSync} from "node:fs"; const data=JSON.parse(readFileSync(0)); const latest=[...data].sort((a,b)=>b.created_on.localeCompare(a.created_on))[0]; if(latest?.versions?.length!==1||latest.versions[0].percentage!==100)process.exit(1); process.stdout.write(latest.versions[0].version_id);'
}
previous="$(tracking_version)"
"${wrangler[@]}" deploy --name "$worker" --assets "./$output" --message "$GITHUB_SHA"
version="$(tracking_version)"
if ! node scripts/verify-hosted.mjs "$url" "$output" || [[ "$(tracking_version)" != "$version" ]]; then
  if [[ "$(tracking_version)" == "$version" && "$version" != "$previous" ]]; then
    "${wrangler[@]}" rollback "$previous" --name "$worker" --message "Hosted verification failed for $GITHUB_SHA"
  fi
  echo "::error::Hosted verification or Worker version check failed. Previous version: $previous."
  exit 1
fi
printf 'Verified %s\nCommit: %s\nWorker version: %s\nRollback version: %s\n' "$url" "$GITHUB_SHA" "$version" "$previous" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

source_commit="$(git log -1 --format='%(trailers:key=MotionLeague-Source,valueonly)' | tr -d '\n')"
printf 'Branch: %s\nSource checkpoint: %s\nWorkflow: %s\nArtifact: %s\n' \
  "${GITHUB_REF_NAME:-unknown}" "${source_commit:-$GITHUB_SHA}" \
  "${GITHUB_SERVER_URL:-}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}" \
  "$output/build-info.json" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
