#!/usr/bin/env bash
set -euo pipefail

version="$(node -p 'require("./package.json").version')"
# NPM_WAIT_ATTEMPTS(기본 30회 × 10초)로 대기 시간을 늘릴 수 있다.
attempts="${NPM_WAIT_ATTEMPTS:-30}"
for ((i = 0; i < attempts; i++)); do
  if [[ "$(npm view "search-visibility@$version" version --prefer-online --fetch-retries=0)" == "$version" ]]; then
    echo "search-visibility@$version is available on npm."
    exit 0
  fi
  sleep 10
done
echo "::error::search-visibility@$version is not visible on npm."
exit 1
