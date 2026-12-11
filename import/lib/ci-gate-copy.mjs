// Copy shared by the web checklist and the extension popup.
export const CI_GATE_COPY = {
  en: {
    title: "CI gate",
    help: "Select rules to check before deployment.",
    rules: {
      noindex: "Check for noindex on pages meant for search",
      "missing-canonical": "Check for a canonical declaration",
      "blocked-ai-bots": "Check robots.txt access for AI search crawlers",
    },
    status: { pass: "Pass", fail: "Fail", unverified: "Unverified", skipped: "Skipped" },
    unverified: "The audit lacks evidence for one or more selected rules.",
    prompt: "Selected CI rules",
  },
  ko: {
    title: "CI 품질 게이트",
    help: "배포 전에 확인할 규칙을 선택하세요.",
    rules: {
      noindex: "검색 대상 페이지의 noindex 확인",
      "missing-canonical": "canonical 선언 확인",
      "blocked-ai-bots": "robots.txt의 AI 검색 크롤러 접근 확인",
    },
    status: { pass: "통과", fail: "실패", unverified: "미확인", skipped: "제외" },
    unverified: "선택한 규칙 중 하나 이상을 판정할 근거가 부족합니다.",
    prompt: "선택한 CI 규칙",
  },
  ja: {
    title: "CI 品質ゲート",
    help: "デプロイ前に確認するルールを選択してください。",
    rules: {
      noindex: "検索対象ページの noindex を確認",
      "missing-canonical": "canonical の宣言を確認",
      "blocked-ai-bots": "robots.txt で AI 検索クローラーのアクセスを確認",
    },
    status: { pass: "合格", fail: "不合格", unverified: "未確認", skipped: "対象外" },
    unverified: "選択したルールの一部を判定する情報が不足しています。",
    prompt: "選択した CI ルール",
  },
  es: {
    title: "Control de CI",
    help: "Selecciona las reglas que quieres comprobar antes del despliegue.",
    rules: {
      noindex: "Comprobar noindex en páginas destinadas a la búsqueda",
      "missing-canonical": "Comprobar la declaración canonical",
      "blocked-ai-bots": "Comprobar el acceso de rastreadores de búsqueda con IA en robots.txt",
    },
    status: { pass: "Aprobado", fail: "Fallido", unverified: "Sin verificar", skipped: "Omitido" },
    unverified: "La auditoría carece de evidencia para una o más reglas seleccionadas.",
    prompt: "Reglas de CI seleccionadas",
  },
  zh: {
    title: "CI 质量门禁",
    help: "选择部署前要检查的规则。",
    rules: {
      noindex: "检查应被搜索收录的页面是否含有 noindex",
      "missing-canonical": "检查 canonical 声明",
      "blocked-ai-bots": "检查 robots.txt 是否允许 AI 搜索爬虫访问",
    },
    status: { pass: "通过", fail: "失败", unverified: "未验证", skipped: "已跳过" },
    unverified: "本次审核缺少判定一项或多项所选规则的依据。",
    prompt: "所选 CI 规则",
  },
};

// The Worker embeds the function source, so all dependencies are arguments.
export function renderCiGate(gate, rules, copy, open, escapeHtml, score, roadmap, lang = "en", renderHelp = () => "", findingHelpKey = () => "general") {
  const help = (key, label) => renderHelp(key, lang, escapeHtml, label);
  const labels = rules.map((rule) =>
    `<div class="ci-help-row"><label class="ci-rule"><input type="checkbox" data-ci-rule="${escapeHtml(rule)}"${gate?.rules.includes(rule) ? " checked" : ""}> ${escapeHtml(copy.rules[rule])} <code>${escapeHtml(rule)}</code></label>${help(rule, copy.rules[rule])}</div>`
  ).join("");
  const results = gate ? `<div><strong>${escapeHtml(copy.status[gate.status])}</strong> ${help(gate.status, copy.status[gate.status])}</div><ul>${
    gate.checks.map(({ rule, status, values }) => `<li><code>${escapeHtml(rule)}</code> · ${escapeHtml(copy.status[status])}${values.length ? ` · ${escapeHtml(values.join(", "))}` : ""} ${help(rule, copy.rules[rule])}</li>`).join("")
  }${(gate.findings ?? []).slice(0, 20).map(finding => `<li>${escapeHtml(finding.item)} · ${escapeHtml(finding.detail)} ${help(findingHelpKey(finding), finding.item)}</li>`).join("")}
  </ul>${gate.status === "unverified" ? `<p>${escapeHtml(copy.unverified)}</p>` : ""}` : "";
  const threshold = roadmap ? `<label class="ci-rule" for="ci-min-score">${escapeHtml(roadmap.minimum)}
    <input id="ci-min-score" type="number" min="0" max="100" step="1" value="${escapeHtml(gate?.minScore ?? "")}"></label>
    <label class="ci-rule" for="ci-severity">${escapeHtml(roadmap.severity)}
      <select id="ci-severity">${["", "error", "warning"].map((value, index) =>
        `<option value="${value}"${(gate?.severity ?? "") === value ? " selected" : ""}>${escapeHtml(roadmap.severityOptions[index])}</option>`).join("")}</select>
    </label>
    ${help("ci-severity", roadmap.severity)}
    <div>${escapeHtml(roadmap.score)} · ${escapeHtml(score?.value == null ? copy.status.unverified : score.value + "/100")} ${help("ci-score", roadmap.score)}</div>
    ${gate ? `<button type="button" class="btn-outline" id="download-sarif">${escapeHtml(roadmap.sarif)}</button>` : ""}` : "";
  return `<details class="card" id="ci-gate"${open ? " open" : ""}>
    <summary>${escapeHtml(copy.title)}</summary>
    <div>${escapeHtml(copy.help)} ${help("ci-gate", copy.title)}</div>${labels}${threshold}<div aria-live="polite">${results}</div>
  </details>`;
}
