#!/usr/bin/env bash
set -euo pipefail

site=${1:-}
site=${site%/}
distribution=${2:-}
if [[ ! "$site" =~ ^https://[a-z0-9.-]+$ ]]; then
  echo 'Usage: bash scripts/smoke-aws.sh https://site-host [cloudfront-host]' >&2
  exit 2
fi

curl_args=(--silent --show-error --max-time 20)
if [[ -n "$distribution" && "$site" != "https://$distribution" ]]; then
  # Keep the public hostname and TLS SNI so a new alias can be checked before DNS cutover.
  curl_args+=(--connect-to "${site#https://}:443:$distribution:443")
fi

fail() {
  echo "Smoke check failed: $*" >&2
  exit 1
}

expect_status() {
  local expected=$1 label=$2
  shift 2
  local actual
  actual=$(curl "${curl_args[@]}" --output /dev/null --write-out '%{http_code}' "$@")
  [[ "$actual" == "$expected" ]] || fail "$label returned HTTP $actual (expected $expected)"
}

home=$(curl "${curl_args[@]}" --fail --retry 5 --retry-all-errors "$site/")
track=$(curl "${curl_args[@]}" --fail "$site/track/after-hours-vol-01")
[[ "$home" == *'<div id="app"></div>'* && "$track" == "$home" ]] || fail 'the direct track URL did not return the app shell'

asset=$(printf '%s\n' "$home" | sed -n 's/.*src="\(\/assets\/[^"]*\.js\)".*/\1/p')
[[ -n "$asset" ]] || fail 'the app shell has no bundled entry asset'
curl "${curl_args[@]}" --fail --output /dev/null "$site$asset"

missing=$(curl "${curl_args[@]}" --output /dev/null --write-out '%{http_code}' "$site/assets/dtp-mix-smoke-missing.js")
[[ "$missing" == 403 || "$missing" == 404 ]] || fail "missing asset returned HTTP $missing"

expect_status 401 'unauthenticated session' "$site/api/auth/session"
expect_status 403 'cross-origin logout' \
  -X POST -H 'Origin: https://example.invalid' "$site/api/auth/logout"
# A same-origin logout with no session is harmless and exercises Origin forwarding.
expect_status 200 'same-origin logout' -X POST -H "Origin: $site" "$site/api/auth/logout"

expect_status 200 'public profile' "$site/api/profile"
expect_status 200 'public catalog' "$site/api/tracks"
expect_status 404 'unknown track' "$site/api/tracks/dtp-mix-smoke-missing"
expect_status 401 'private library' "$site/api/admin/tracks"
expect_status 206 'MP3 byte range' --range 0-1023 "$site/demo/after-hours-vol-01.mp3"
echo 'CloudFront smoke checks passed: SPA navigation, assets, auth, catalog, and audio ranges.'
