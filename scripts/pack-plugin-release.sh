#!/usr/bin/env bash
# Runs in the disposable build job. Only the tarball crosses into the OIDC job.
set -euo pipefail
cd "$(dirname "$0")/.."
case ${1:-} in
  sdk) dir=packages/plugin-sdk; filters=(--filter '@t3tools/web...') ;;
  cli) dir=packages/plugin-frontend-cli; filters=() ;;
  *) echo "Expected sdk or cli" >&2; exit 2 ;;
esac
out="${RUNNER_TEMP:?Run in the GitHub Actions build job}/release"
mkdir "$out"
name=$(node -p "require('./$dir/package.json').name")
previous=$(npm view "$name@latest" version --prefer-online)
[[ $previous =~ ^0\.0\.0-([0-9]{8})\.([1-9][0-9]*)$ ]] || { echo "Unexpected latest version: $previous" >&2; exit 1; }
day=$(date -u +%Y%m%d)
[[ $day < ${BASH_REMATCH[1]} ]] && { echo "Latest version is ahead of UTC" >&2; exit 1; }
next=$((BASH_REMATCH[2] + 1))
# The manifest can reserve a higher minimum counter when npm has staged a version.
minimum=$(node -p "require('./$dir/package.json').version")
[[ $minimum =~ ^0\.0\.0-[0-9]{8}\.([1-9][0-9]*)$ ]] || { echo "Unexpected package version: $minimum" >&2; exit 1; }
if (( BASH_REMATCH[1] > next )); then next=${BASH_REMATCH[1]}; fi
version="0.0.0-$day.$next"
echo "Preparing $name@$version"
# Keep subsequent package scripts scoped to the filtered install.
export pnpm_config_verify_deps_before_run=false
pnpm --filter "$name" "${filters[@]}" install --frozen-lockfile
(
  cd "$dir"
  npm pkg set "version=$version"
  pnpm test
  npm pack --pack-destination "$out" --silent
)
archive="$out/$name-$version.tgz"
test -s "$archive"
if [[ $1 == sdk ]]; then
  catalog="$RUNNER_TEMP/catalog"
  git clone --quiet --depth 1 --branch main https://github.com/ChrisLally/t3code-plugin-catalog.git "$catalog"
  pnpm --dir "$dir" run check:release --catalog "$catalog" --archive "$archive"
fi
npm publish "$archive" --dry-run --access public --tag latest --ignore-scripts
if [[ -n ${GITHUB_OUTPUT:-} ]]; then
  echo "version=$version" >> "$GITHUB_OUTPUT"
fi
