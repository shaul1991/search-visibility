#!/usr/bin/env bash
set -euo pipefail

version="$(node -p 'require("./package.json").version')"
# NPM_WAIT_ATTEMPTS(기본 30회 × 10초)로 대기 시간을 늘릴 수 있다.
attempts="${NPM_WAIT_ATTEMPTS:-30}"
# 산술식에 넣기 전에 숫자인지 확인한다. 아니면 bash가 값 안의 명령 치환까지 실행한다.
if [[ ! "$attempts" =~ ^[1-9][0-9]{0,3}$ ]]; then
  echo "::error::NPM_WAIT_ATTEMPTS must be a whole number from 1 to 9999."
  exit 2
fi
for ((i = 0; i < attempts; i++)); do
  if [[ "$(npm view "search-visibility@$version" version --prefer-online --fetch-retries=0)" == "$version" ]]; then
    echo "search-visibility@$version is available on npm."
    exit 0
  fi
  sleep 10
done
echo "::error::search-visibility@$version is not visible on npm."
exit 1
