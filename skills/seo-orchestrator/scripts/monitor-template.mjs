export const MONITOR_COPY = {
  en: { copyMonitor: "Copy Monitor YAML", copiedMonitor: "Monitor YAML copied!" },
  ko: { copyMonitor: "모니터링 YAML 복사", copiedMonitor: "모니터링 YAML 복사됨!" },
  ja: { copyMonitor: "監視YAMLをコピー", copiedMonitor: "コピー完了!" },
  es: { copyMonitor: "Copiar YAML de monitoreo", copiedMonitor: "¡YAML copiado!" },
  zh: { copyMonitor: "复制监控 YAML", copiedMonitor: "已复制监控 YAML!" },
};

// The web checklist inlines this function with toString() and the extension runs a copy of
// this module, so it must stay self-contained: no module-scope identifiers, no imports and no
// named inner functions (bundlers wrap those with helpers that the page does not define).
// Release checklist: keep both "1.10.0" literals equal to package.json "version"
// (tests/v1101-monitor-cli.test.mjs fails until they match). The web checklist publishes this
// pinned version as soon as the bump reaches main, so push the version bump together with its
// release tag and confirm `npm view search-visibility@<version>` before the web deploy lands.
export function buildMonitorWorkflow({ url = "", schedule = "0 0 * * 1", lang = "en", version = "1.10.0" } = {}) {
  const ko = lang === "ko";
  const safeLang = ko ? "ko" : "en";
  const cron = String(schedule || "").trim();
  const safeCron = /^[0-9*,\/-]+(?: [0-9*,\/-]+){4}$/.test(cron) && cron.length <= 60 ? cron : "0 0 * * 1";
  const pinned = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/.test(String(version)) ? String(version) : "1.10.0";
  const cli = `npx --yes search-visibility@${pinned}`;

  // Only origin + path of an http(s) URL, and only when every character is inert in a
  // double-quoted YAML scalar and never reaches the shell except through "$VARIABLE".
  // WHATWG URL leaves a few path characters raw ($ & ' | and ^ on Node 18); they are
  // percent-encoded instead of dropping the default. A host with such characters is dropped.
  let defaultUrl = "";
  try {
    const parsed = new URL(String(url || "").trim());
    let path = "";
    for (const character of parsed.pathname) {
      const code = character.charCodeAt(0);
      path += /^[A-Za-z0-9._~%:\/\-\[\]+,;=@!*()]$/.test(character) ? character
        : code > 0x7e ? encodeURIComponent(character) : "%" + code.toString(16).toUpperCase().padStart(2, "0");
    }
    const candidate = parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.origin + path : "";
    defaultUrl = /^https?:\/\/[A-Za-z0-9._~%:\/\-\[\]+,;=@!*()]+$/.test(candidate) ? candidate : "";
  } catch {
    defaultUrl = "";
  }
  const defaultUrlEnv = defaultUrl ? `\n          SEARCH_VISIBILITY_DEFAULT_URL: "${defaultUrl}"` : "";

  const header = ko ? `# Search Visibility 모니터: 매주 SEO·AI 검색 가시성을 점검하고 추이 대시보드를 커밋합니다.
# 설정 방법
#   1. 저장소 최상위의 .github/workflows/search-visibility-monitor.yml로 저장해 기본 브랜치에 push합니다.
#   2. Settings → Secrets and variables → Actions → Variables에서 SEARCH_VISIBILITY_URL에 점검할 URL을 넣습니다.
#      아래 SEARCH_VISIBILITY_DEFAULT_URL이 있으면 생략할 수 있고, 저장소 변수가 우선합니다.
#   3. 선택 시크릿(Settings → Secrets and variables → Actions → Secrets):
#      알림용 SLACK_WEBHOOK_URL, DISCORD_WEBHOOK_URL
#      AI 답변 프로브용 OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY, PERPLEXITY_API_KEY (저장소 최상위 prompts.json 필요)
#   4. Actions → Search Visibility Monitor → Run workflow로 첫 실행을 시작합니다.
#   commit job이 403으로 실패하면 Settings → Actions → General → Workflow permissions에서
#   "Read and write permissions"를 허용하고 브랜치 보호 규칙을 확인합니다.
# 결과: reports/history/<날짜>/, 추이 대시보드 reports/dashboard/index.html
# 보고서 언어는 en 또는 ko만 지원합니다(--lang).
# search-visibility 버전을 ${pinned}로 고정했습니다. 올리려면 아래 @${pinned}을 모두 바꿉니다.` : `# Search Visibility Monitor: weekly SEO & AI search visibility audit with a committed trend dashboard.
# Setup
#   1. Save this file as .github/workflows/search-visibility-monitor.yml at the repository root and push it to the default branch.
#   2. Settings → Secrets and variables → Actions → Variables: set SEARCH_VISIBILITY_URL to the URL to audit.
#      Optional when SEARCH_VISIBILITY_DEFAULT_URL is set below; the repository variable wins.
#   3. Optional secrets (Settings → Secrets and variables → Actions → Secrets):
#      alerts: SLACK_WEBHOOK_URL, DISCORD_WEBHOOK_URL
#      AI answer probes: OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY, PERPLEXITY_API_KEY (needs prompts.json at the repository root)
#   4. Actions → Search Visibility Monitor → Run workflow starts the first run.
#   If the commit job fails with 403, allow Settings → Actions → General → Workflow permissions →
#   "Read and write permissions" and check branch protection rules.
# Results: reports/history/<date>/ and the trend dashboard reports/dashboard/index.html
# Report language: en or ko only (--lang).
# search-visibility is pinned to ${pinned}. To upgrade, replace every @${pinned} below.`;

  const missingUrl = ko
    ? "저장소 변수 SEARCH_VISIBILITY_URL을 설정하세요(Settings → Secrets and variables → Actions → Variables)."
    : "Set the repository variable SEARCH_VISIBILITY_URL (Settings → Secrets and variables → Actions → Variables).";
  const pushFailed = ko
    ? "git push에 실패했습니다. Settings → Actions → General → Workflow permissions에서 Read and write permissions를 허용했는지, 브랜치 보호 규칙이 github-actions[bot]의 push를 막지 않는지 확인하세요. 실행 중에 브랜치가 앞서 나갔다면 다시 실행하세요."
    : "git push failed. Allow Settings → Actions → General → Workflow permissions → Read and write permissions, and make sure branch protection lets github-actions[bot] push. If the branch moved during the run, run the workflow again.";
  const noChanges = ko ? "커밋할 보고서 변경이 없습니다." : "No report changes to commit.";

  return `${header}
name: Search Visibility Monitor
on:
  schedule:
    - cron: "${safeCron}"
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: search-visibility-monitor
  cancel-in-progress: false

jobs:
  audit:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: actions/setup-node@v6
        with:
          node-version: 24
      - name: Audit
        env:
          SEARCH_VISIBILITY_URL: \${{ vars.SEARCH_VISIBILITY_URL }}${defaultUrlEnv}
          SLACK_WEBHOOK_URL: \${{ secrets.SLACK_WEBHOOK_URL }}
          DISCORD_WEBHOOK_URL: \${{ secrets.DISCORD_WEBHOOK_URL }}
        run: |
          URL="\${SEARCH_VISIBILITY_URL:-\${SEARCH_VISIBILITY_DEFAULT_URL:-}}"
          if [ -z "$URL" ]; then
            echo "::error title=Search Visibility Monitor::${missingUrl}"
            exit 2
          fi
          RUN_DATE=$(date -u +%Y-%m-%d)
          echo "RUN_DATE=$RUN_DATE" >> "$GITHUB_ENV"
          OUT="reports/history/$RUN_DATE"
          rm -rf "$OUT"
          ARGS=("$URL" --crawl --out "$OUT" --lang ${safeLang})
          if [ -n "$SLACK_WEBHOOK_URL" ]; then ARGS+=(--notify-slack "$SLACK_WEBHOOK_URL" --notify-on warn); fi
          if [ -n "$DISCORD_WEBHOOK_URL" ]; then ARGS+=(--notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn); fi
          ${cli} "\${ARGS[@]}"
      - name: AI probe
        if: hashFiles('prompts.json') != ''
        continue-on-error: true
        env:
          OPENAI_API_KEY: \${{ secrets.OPENAI_API_KEY }}
          ANTHROPIC_API_KEY: \${{ secrets.ANTHROPIC_API_KEY }}
          GEMINI_API_KEY: \${{ secrets.GEMINI_API_KEY }}
          PERPLEXITY_API_KEY: \${{ secrets.PERPLEXITY_API_KEY }}
        run: |
          rm -rf "reports/probes/$RUN_DATE"
          ${cli} --probe prompts.json --max-requests 12 --out "reports/probes/$RUN_DATE" --lang ${safeLang}
      - name: Dashboard
        run: |
          mkdir -p reports/dashboard
          rm -f reports/dashboard/index.html
          mapfile -t HISTORY < <(find reports/history -mindepth 2 -maxdepth 2 -name report.json | sort | tail -n 10)
          if [ "\${#HISTORY[@]}" -ge 2 ]; then
            ${cli} compare "\${HISTORY[@]}" --output reports/dashboard/index.html --lang ${safeLang}
          elif [ -f "reports/history/$RUN_DATE/index.html" ]; then
            cp "reports/history/$RUN_DATE/index.html" reports/dashboard/index.html
          fi
      - uses: actions/upload-artifact@v7
        with:
          name: search-visibility-reports
          path: reports/
          if-no-files-found: error
          retention-days: 1

  commit:
    needs: audit
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v6
      - uses: actions/download-artifact@v8
        with:
          name: search-visibility-reports
          path: reports
      - name: Commit history and dashboard
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add -A reports
          if git diff --cached --quiet; then
            echo "${noChanges}"
            exit 0
          fi
          git commit -m "chore(monitor): update visibility history ($(date -u +%Y-%m-%d))"
          if ! git push; then
            echo "::error title=Search Visibility Monitor::${pushFailed}"
            exit 1
          fi
`;
}
