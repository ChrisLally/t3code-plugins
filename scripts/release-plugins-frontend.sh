#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --publish ) ]]; then
  echo "Usage: pnpm release:frontend [--publish]" >&2
  exit 2
fi
SECONDS=0
trap 'echo "Release elapsed: ${SECONDS}s" >&2' EXIT
timed() {
  local TIMEFORMAT="$1: %3Rs"
  shift
  time "$@"
}

repo=ChrisLally/t3code-plugins
sha=$(git rev-parse HEAD)
publish=${1:-}
latest() {
  curl -fsSL "https://api.github.com/repos/$repo/releases/latest" |
    node -p 'JSON.parse(require("node:fs").readFileSync(0,"utf8")).tag_name'
}
check_main() {
  if [[ -n $(git status --porcelain) || $(gh api "repos/$repo/commits/main" --jq .sha) != "$sha" ]]; then
    echo "Publish only from a clean checkout at the current GitHub main commit." >&2
    exit 1
  fi
}
if [[ $publish ]]; then timed "Check main" check_main; fi
previous=$(timed "Read latest release" latest)
if [[ ! ${previous#frontend-} =~ ^v0\.0\.0-([0-9]{8})\.([0-9]+)$ ]]; then
  echo "Unexpected latest frontend tag: $previous" >&2
  exit 1
fi
day=${BASH_REMATCH[1]}
number=${BASH_REMATCH[2]}
if [[ $publish ]]; then
  # Checkouts may skip tags when fetching, and GitHub creates release tags remotely.
  git fetch --quiet "https://github.com/$repo.git" "refs/tags/$previous:refs/tags/$previous"
  if ! git merge-base --is-ancestor "$previous" "$sha"; then
    echo "The latest release $previous is not an ancestor of $sha." >&2
    exit 1
  fi
fi
today=$(date -u +%Y%m%d)
if [[ $today < $day ]]; then
  echo "The latest release is ahead of the local UTC date." >&2
  exit 1
fi
export VITE_PLUGINS_RELEASE="0.0.0-$today.$((10#$number + 1))"
out=$(mktemp -d "${TMPDIR:-/tmp}/t3code-release.XXXXXXXX")
out=$(cd "$out" && pwd -P)
echo "Building $VITE_PLUGINS_RELEASE from $sha in $out"
(
  unset GH_TOKEN GITHUB_TOKEN
  export T3_PLUGIN_CATALOG="$out/catalog"
  timed "Clone catalog" git clone --quiet --depth 1 --branch main --single-branch \
    https://github.com/ChrisLally/t3code-plugin-catalog.git "$T3_PLUGIN_CATALOG"
  echo "Bundling Plugin Manager from catalog $(git -C "$T3_PLUGIN_CATALOG" rev-parse HEAD)"
  (
    timed "Frontend unit tests" pnpm --dir apps/web exec vp test run --project unit src/plugins/ src/lib/desktopCompatibility.test.ts
    timed "Installer tests" node --test apps/web/scripts/plugins.test.mjs
  ) &
  tests=$!
  build_status=0
  T3CODE_GT_CACHE="${T3CODE_GT_CACHE:-1}" T3CODE_WEB_SOURCEMAP=0 NODE_OPTIONS=--max-old-space-size=6144 \
    timed "Frontend build" pnpm --dir apps/web exec vp build --outDir "$out/t3code-plugins" || build_status=$?
  # Reap the tests even if the build fails. Never package a partial result.
  wait "$tests"
  if (( build_status )); then exit "$build_status"; fi
  timed "Catalog compatibility" node apps/web/scripts/check-catalog.mjs "$out/t3code-plugins/plugin-host.json" "$T3_PLUGIN_CATALOG"
  cd "$out"
  # Settings keys installed snapshots and approvals by installation.
  # Keep this release namespace stable and omit checkout paths and plugins.
  mkdir t3code-plugins/plugins
  echo '{"installation":"42d30981c4e34beb9a059d59c145a073","entries":[]}' > t3code-plugins/plugins/registry.json
  echo "$VITE_PLUGINS_RELEASE" > t3code-plugins/VERSION.txt
  timed "Package ZIP" python3 - <<'PY'
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED

root = Path("t3code-plugins")
compressed = {".zst", ".woff2", ".png", ".jpg", ".jpeg", ".webp"}
with ZipFile("t3code-plugins.zip", "w", ZIP_DEFLATED) as archive:
    archive.write(root)
    for path in sorted(root.rglob("*")):
        archive.write(path, compress_type=ZIP_STORED if path.suffix.lower() in compressed else ZIP_DEFLATED)
PY
  timed "Generate checksum" sha256sum t3code-plugins.zip > t3code-plugins.zip.sha256
  timed "Check checksum" sha256sum --check t3code-plugins.zip.sha256
  timed "Verify ZIP" python3 - <<'PY'
import json, os, re, zipfile

with zipfile.ZipFile("t3code-plugins.zip") as archive:
    bad = archive.testzip()
    if bad:
        raise SystemExit(f"Corrupt ZIP entry: {bad}")

    def read(path):
        data = archive.read("t3code-plugins/" + path)
        if not data:
            raise SystemExit(f"Empty file: {path}")
        return data

    if read("VERSION.txt").decode().strip() != os.environ["VITE_PLUGINS_RELEASE"]:
        raise SystemExit("Frontend version does not match release tag")
    if not json.loads(read("third-party-licenses.json"))["entries"]:
        raise SystemExit("Missing third-party notices")
    if json.loads(read("plugins/registry.json")) != {
        "installation": "42d30981c4e34beb9a059d59c145a073", "entries": []
    }:
        raise SystemExit("Release must preserve the installation ID and ship no plugins")
    scripts = re.findall(r'<script\b[^>]*\bsrc="([^"]+)"', read("index.html").decode())
    if not scripts:
        raise SystemExit("Missing frontend entry script")
    for script in scripts:
        read(script.removeprefix("/"))
PY
)
if [[ -z $publish ]]; then
  echo "Verified $out/t3code-plugins.zip"
  exit 0
fi
timed "Recheck main" check_main
current=$(timed "Recheck latest release" latest)
if [[ $current != "$previous" ]]; then
  echo "Latest release changed during the build. Run again." >&2
  exit 1
fi
url="https://github.com/$repo"
{
  echo "## What's changed"
  echo
  if ! git grep -q 'readonly repositoryId: number' "$previous" -- ':(glob)apps/web/src/plugins/**/installSource.ts'; then
    echo '- Save client-only edits before updating. Reinstall older GitHub plugins and record custom GitHub catalog URLs before resetting and re-adding them.'
  fi
  git log --first-parent --format='- %s' "$previous..$sha"
  echo
  echo "Plugin Manager from [the catalog](https://github.com/ChrisLally/t3code-plugin-catalog/tree/$(git -C "$out/catalog" rev-parse HEAD)/plugins/plugin-manager)."
  echo
  echo "## Full changelog"
  echo "$url/compare/$previous...$sha"
  echo
  echo 'Run `npx t3code-plugins@latest` on the computer running T3 Code Desktop with Node.js 22.14 or newer, or download `t3code-plugins.zip` below.'
  echo "[Installation and updates]($url/blob/$sha/docs/user/plugins.md)"
} > "$out/notes.md"
timed "Publish GitHub release" gh release create "frontend-v$VITE_PLUGINS_RELEASE" --repo "$repo" --target "$sha" --latest \
  --title "T3 Code Plugins Frontend v$VITE_PLUGINS_RELEASE" --notes-file "$out/notes.md" \
  "$out/t3code-plugins.zip" "$out/t3code-plugins.zip.sha256"
timed "Clean up" rm -rf -- "$out"
