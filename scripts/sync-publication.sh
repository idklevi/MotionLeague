#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  --check|--push) mode="$1" ;;
  *) echo "Usage: bash scripts/sync-publication.sh --check|--push" >&2; exit 2 ;;
esac
source_repo="$(git rev-parse --show-toplevel)"
test -z "$(git -C "$source_repo" status --porcelain)" || {
  echo "Commit or isolate pending work before synchronizing." >&2
  exit 1
}
command -v gitleaks >/dev/null
publication="$(mktemp -d)"
trap 'rm -rf "$publication"' EXIT
git clone --quiet --branch develop https://github.com/idklevi/MotionLeague.git "$publication"
base="$(git -C "$publication" log --format='%(trailers:key=MotionLeague-Source,valueonly)' | awk '/^[0-9a-f]+$/ && length == 40 && !found { print; found = 1 }')"
[[ "$base" =~ ^[0-9a-f]{40}$ ]]
head="$(git -C "$source_repo" rev-parse HEAD)"
git -C "$source_repo" merge-base --is-ancestor "$base" "$head"
git -C "$source_repo" diff --binary "$base" "$head" -- . \
  ':(exclude)docs/PHYSICAL_VALIDATION_LOG.md' ':(exclude)references/**' \
  ':(exclude)MotionLeague_Complete_Research_Archive/**' > "$publication/.git/update.patch"
if [[ ! -s "$publication/.git/update.patch" ]]; then
  echo "No publishable changes since $base."
  exit 0
fi
git -C "$publication" apply --index "$publication/.git/update.patch"
cd "$publication"
git diff --cached --check
git diff --cached --name-only -z --diff-filter=ACMR | node --input-type=module -e '
  import {readFileSync} from "node:fs";
  const files = readFileSync(0, "utf8").split("\0").filter(Boolean);
  for (const path of files) {
    const internal = /(^|\/)(\.env(?!\.example$)|node_modules|\.codex|\.wrangler|node-cache|private|recordings|research-archive)(\/|$|\.)/i;
    const sensitiveText = /(?:\/Users\/[^/\s]+\/|[a-z]:[\\/]Users[\\/]|neeraj-(?:mac|phone)-pilot)/i;
    const unreviewedAsset = /\.(?:mp4|webm|mov|m4a|wav|mp3|y4m|task|wasm|zip|pdf)$/i;
    if (internal.test(path) || unreviewedAsset.test(path) || sensitiveText.test(readFileSync(path, "utf8"))) {
      console.error("Public data review required for " + path);
      process.exitCode = 1;
    }
  }
'
gitleaks git --staged --redact=100
git diff --cached --stat
if [[ "$mode" == --check ]]; then exit 0; fi
git -c user.name=idklevi -c user.email=136194055+idklevi@users.noreply.github.com commit \
  -m "$(git -C "$source_repo" log -1 --format=%s)" -m "MotionLeague-Source: $head"
gitleaks git --log-opts='--all' --redact=100
git push origin HEAD:refs/heads/develop
published="$(git rev-parse HEAD)"
test "$(git ls-remote origin refs/heads/develop | cut -f1)" = "$published"
printf 'Published https://github.com/idklevi/MotionLeague/commit/%s\n' "$published"
