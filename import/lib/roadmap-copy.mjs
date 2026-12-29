export const ROADMAP_COPY = {
  en: {
    inspect: "Highlight live image and heading issues (30s)",
    severity: "Fail on audit findings", severityOptions: ["Selected rules and score", "Failures", "Warnings and failures"],
    minimum: "Minimum CI score (optional)", score: "CI rule score", sarif: "Download SARIF",
    verifyGate: "After making edits, rerun the selected CI policy:",
    drafts: "Analyze content and draft edits", draftNote: "Review before publishing. Open Import for robots policies, local log analysis and saved probe runs.",
    draftDownload: "Download drafts as JSON", noDrafts: "No draft could be generated from the observed evidence.",
    probe: "Collect API answers with the CLI or MCP, then open observations.config.json here.",
  },
  ko: {
    inspect: "이미지·제목 문제 실시간 강조 (30초)",
    severity: "진단 심각도 실패 기준", severityOptions: ["선택 규칙과 점수", "실패", "경고와 실패"],
    minimum: "최소 CI 점수 (선택)", score: "CI 규칙 점수", sarif: "SARIF 다운로드",
    verifyGate: "수정한 뒤 선택한 CI 정책으로 다시 점검해 주세요.",
    drafts: "본문 분석 및 검토용 초안 생성", draftNote: "게시하기 전에 검토하세요. robots 정책, 로컬 로그 분석, 저장한 프로브 결과는 가져오기 화면에서 열 수 있습니다.",
    draftDownload: "초안 JSON 다운로드", noDrafts: "관측한 근거로 생성할 수 있는 초안이 없습니다.",
    probe: "CLI 또는 MCP로 API 답변을 수집한 뒤 여기서 observations.config.json을 여세요.",
  },
  ja: {
    inspect: "画像と見出しの問題を強調（30秒）",
    severity: "診断結果の失敗条件", severityOptions: ["選択したルールとスコア", "失敗", "警告と失敗"],
    minimum: "CI の最低スコア（任意）", score: "CI ルールのスコア", sarif: "SARIF をダウンロード",
    verifyGate: "修正後に、選択した CI ポリシーで再確認してください。",
    drafts: "本文分析と確認用の下書きを生成", draftNote: "公開前に確認してください。robots ポリシー、ローカルログ分析、保存したプローブ結果は取り込み画面で開けます。",
    draftDownload: "下書きを JSON でダウンロード", noDrafts: "確認できた情報から下書きを生成できませんでした。",
    probe: "CLI または MCP で API の回答を収集し、ここで observations.config.json を開きます。",
  },
  es: {
    inspect: "Resaltar problemas de imágenes y títulos (30 s)",
    severity: "Bloquear por hallazgos de auditoría", severityOptions: ["Reglas y puntuación elegidas", "Fallos", "Advertencias y fallos"],
    minimum: "Puntuación mínima de CI (opcional)", score: "Puntuación de las reglas de CI", sarif: "Descargar SARIF",
    verifyGate: "Tras los cambios, ejecuta de nuevo la política de CI seleccionada.",
    drafts: "Analizar contenido y generar borradores", draftNote: "Revisa antes de publicar. Abre Importar para configurar robots, analizar logs locales o abrir sondeos guardados.",
    draftDownload: "Descargar borradores en JSON", noDrafts: "La evidencia observada no permite generar un borrador.",
    probe: "Recopila respuestas de API con la CLI o MCP y abre aquí observations.config.json.",
  },
  zh: {
    inspect: "实时标出图片与标题问题（30 秒）",
    severity: "按检查结果阻断", severityOptions: ["所选规则与分数", "失败", "警告与失败"],
    minimum: "最低 CI 分数（可选）", score: "CI 规则分数", sarif: "下载 SARIF",
    verifyGate: "修改后，按所选 CI 策略重新检查。",
    drafts: "分析内容并生成待审核草稿", draftNote: "发布前请先审核。可在导入页面设置 robots 策略、分析本地日志和查看已保存的探测结果。",
    draftDownload: "下载 JSON 草稿", noDrafts: "根据已观测的信息无法生成草稿。",
    probe: "通过 CLI 或 MCP 采集 API 回答，然后在此打开 observations.config.json。",
  },
};

// Shared rendering for the two live audits. The Worker serializes this function.
export function renderDrafts(result, copy, escapeHtml) {
  const files = (result?.assets ?? []).map(asset =>
    `<details><summary>${escapeHtml(asset.path)}</summary><pre class="prompt-box">${escapeHtml(asset.content)}</pre></details>`).join("");
  const warnings = (result?.warnings ?? []).map(warning =>
    `<li><code>${escapeHtml(warning.code)}</code>${warning.url ? ` · ${escapeHtml(warning.url)}` : ""}</li>`).join("");
  return `<section class="card">
    <button type="button" class="btn-outline" id="generate-drafts">${escapeHtml(copy.drafts)}</button>
    <p>${escapeHtml(copy.draftNote)}</p>
    ${result ? `${files || `<p>${escapeHtml(copy.noDrafts)}</p>`}${warnings ? `<ul>${warnings}</ul>` : ""}
      <button type="button" class="btn-outline" id="download-drafts">${escapeHtml(copy.draftDownload)}</button>` : ""}
  </section>`;
}

export function downloadJson(value, name, document) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
