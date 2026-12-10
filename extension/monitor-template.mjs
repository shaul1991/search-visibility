export const MONITOR_COPY = {
  en: { copyMonitor: "Copy Monitor YAML", copiedMonitor: "Monitor YAML copied!" },
  ko: { copyMonitor: "모니터링 YAML 복사", copiedMonitor: "모니터링 YAML 복사됨!" },
  ja: { copyMonitor: "監視YAMLをコピー", copiedMonitor: "コピー完了!" },
  es: { copyMonitor: "Copiar YAML de monitoreo", copiedMonitor: "¡YAML copiado!" },
  zh: { copyMonitor: "复制监控 YAML", copiedMonitor: "已复制监控 YAML!" },
};

export function buildMonitorWorkflow({ url = "", schedule = "0 0 * * 1", lang = "en" } = {}) {
  const safeLang = lang === "ko" ? "ko" : "en";
  const safeCron = /^[0-9*,/\-\s]{9,40}$/.test(String(schedule || "")) ? String(schedule).trim() : "0 0 * * 1";
  const cleanUrl = /^https?:\/\/[^\s"'<>]+$/i.test(String(url || "").trim()) ? String(url).trim() : "";
  const urlComment = cleanUrl ? ` # e.g. ${cleanUrl}` : "";

  return `name: Search Visibility Monitor
on:
  schedule:
    - cron: "${safeCron}"
  workflow_dispatch:

permissions:
  contents: write

jobs:
  monitor:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: 24
      - name: Run scheduled visibility audit and build trend dashboard
        env:
          SEARCH_VISIBILITY_URL: \${{ vars.SEARCH_VISIBILITY_URL }}${urlComment}
          SLACK_WEBHOOK_URL: \${{ secrets.SLACK_WEBHOOK_URL }}
          DISCORD_WEBHOOK_URL: \${{ secrets.DISCORD_WEBHOOK_URL }}
          OPENAI_API_KEY: \${{ secrets.OPENAI_API_KEY }}
          ANTHROPIC_API_KEY: \${{ secrets.ANTHROPIC_API_KEY }}
          GEMINI_API_KEY: \${{ secrets.GEMINI_API_KEY }}
          PERPLEXITY_API_KEY: \${{ secrets.PERPLEXITY_API_KEY }}
        run: |
          test -n "$SEARCH_VISIBILITY_URL" || { echo "Set the SEARCH_VISIBILITY_URL repository variable."; exit 2; }
          DATE=$(date -u +%Y-%m-%d)
          OUT="reports/history/$DATE"
          rm -rf "$OUT"
          ARGS=("$SEARCH_VISIBILITY_URL" --crawl --out "$OUT" --lang ${safeLang})
          if [ -n "$SLACK_WEBHOOK_URL" ]; then ARGS+=(--notify-slack "$SLACK_WEBHOOK_URL" --notify-on warn); fi
          if [ -n "$DISCORD_WEBHOOK_URL" ]; then ARGS+=(--notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn); fi
          npx --yes search-visibility "\${ARGS[@]}"

          if [ -f "prompts.json" ]; then
            rm -rf "reports/probes/$DATE"
            npx --yes search-visibility --probe prompts.json --max-requests 12 --out "reports/probes/$DATE" --lang ${safeLang} || true
          fi

          mkdir -p reports/dashboard
          rm -f reports/dashboard/index.html
          HISTORY=($(ls -1 reports/history/*/report.json 2>/dev/null | sort | tail -n 10))
          if [ "\${#HISTORY[@]}" -ge 2 ]; then
            npx --yes search-visibility compare "\${HISTORY[@]}" --output reports/dashboard/index.html --lang ${safeLang}
          elif [ -f "$OUT/index.html" ]; then
            cp "$OUT/index.html" reports/dashboard/index.html
          fi
      - name: Commit updated history and trend dashboard
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add reports/
          git diff --cached --quiet || git commit -m "chore(monitor): update visibility history ($(date -u +%Y-%m-%d))"
          git push
`;
}
