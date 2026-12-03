#!/usr/bin/env bash
set -euo pipefail

version="$(node -p 'require("./package.json").version')"
for _ in {1..30}; do
  if [[ "$(npm view "search-visibility@$version" version --prefer-online --fetch-retries=0)" == "$version" ]]; then
    echo "search-visibility@$version is available on npm."
    exit 0
  fi
  sleep 10
done
echo "::error::search-visibility@$version is not visible on npm."
exit 1
