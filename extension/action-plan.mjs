// Runs in the Worker checklist and the popup without dependencies.
export function contentView(page, lang) {
  if (!page) return "";
  const i = Math.max(0, ["en", "ko", "ja", "es", "zh"].indexOf(lang));
  const title = [
    "Content review · draft",
    "본문 분석 · 수정 초안",
    "本文分析と変更案",
    "Contenido y borradores",
    "内容分析与草稿",
  ][i];
  const note = [
    "Observed signals only. Review before publishing.",
    "관측한 신호입니다. 게시 전 검토하세요.",
    "観測した情報です。公開前に確認してください。",
    "Señales observadas. Revisa antes de publicar.",
    "仅为观测信号，发布前请审核。",
  ][i];
  const esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  return (
    "<section class='card' style='overflow-wrap:anywhere'><h3>" +
    title +
    "</h3>" +
    note +
    "<p>" +
    esc(page.preview?.url) +
    "<br><strong>" +
    esc(page.preview?.title) +
    "</strong><br>" +
    esc(page.preview?.description) +
    "</p>" +
    (page.edits || [])
      .map((e) => "<pre style='white-space:pre-wrap'>− " + esc(e.before) + "<br>+ " + esc(e.html) + "</pre>")
      .join("") +
    "<details><summary>GEO · FAQ · JSON</summary><pre style='white-space:pre-wrap'>" +
    esc(JSON.stringify(page, null, 2)) +
    "</pre></details></section>"
  );
}

export function actionPlan({ pageAccess, indexing, canonical, ciRules, structuredData, page, truncated }) {
  if (pageAccess)
    return [
      { id: "access", priority: 1, evidence: [pageAccess.reason || pageAccess.status || "HTTP"], effort: 2 },
    ];
  const actions = [];
  const add = (id, priority, evidence, effort = 1, draft) =>
    actions.push({ id, priority, evidence, effort, ...(draft && { draft }) });
  if (indexing?.intent !== "exclude") {
    const blocks = indexing?.blocks || [];
    if (blocks.length)
      add(
        ciRules?.noindex?.status === "fail" ? "index" : "intent",
        1,
        blocks.map((b) => [b.source, b.scope, b.directive].filter(Boolean).join(" · ")),
        2,
      );
    if (ciRules?.["blocked-ai-bots"]?.status === "fail") add("robots", 1, ciRules["blocked-ai-bots"].values, 2);
    const urls = [
      ...new Set([...(canonical?.html || []), ...(canonical?.header || [])].map((x) => x.url).filter(Boolean)),
    ];
    if (urls.length > 1) add("canonical", 2, urls, 2);
  }
  for (const b of structuredData?.blocks || []) {
    if (b.state === "syntax-error") add("schema", 2, ["JSON-LD #" + b.index, b.error], 2);
    else if (b.state === "missing-required")
      add(
        "properties",
        2,
        b.checks.filter((c) => !c.ok && c.requirement === "required").map((c) => c.property),
        2,
      );
  }
  if (page && !truncated && indexing?.intent !== "exclude" && !indexing?.blocks?.length) {
    const heading = String(page.h1?.[0] || "")
      .trim()
      .slice(0, 100);
    const safe = heading.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    if (!page.title?.trim()) add("title", 2, ["head > title"], 1, safe && "<title>" + safe + "</title>");
    if (!page.meta?.description?.trim()) add("description", 3, ["meta[name=description]"]);
  }
  return actions.sort((a, b) => a.priority - b.priority);
}

export function priorities(pages) {
  const groups = new Map();
  for (const page of pages) {
    const entries =
      page.error || page.pageAccess || page.status >= 400
        ? actionPlan({ pageAccess: page.pageAccess || { reason: "fetch" } })
        : page.actions;
    if (!Array.isArray(entries)) continue;
    for (const a of entries) {
      if (!a || typeof a.id !== "string" || !Number.isInteger(a.priority)) continue;
      if (!groups.has(a.id)) groups.set(a.id, { ...a, targets: [] });
      const item = groups.get(a.id);
      if (!item.targets.includes(page.target)) item.targets.push(page.target);
    }
  }
  return [...groups.values()]
    .sort(
      (a, b) => a.priority - b.priority || b.targets.length - a.targets.length || a.id.localeCompare(b.id, "en"),
    )
    .slice(0, 3)
    .map((item) => ({
      ...item,
      affected: item.targets.length,
      ...(item.targets.length > 1 && { draft: undefined, evidence: [item.id] }),
    }));
}

// Also serialized into the Worker checklist. Only known IDs can select instructions.
export function actionView(actions, lang, plain = false) {
  if (!Array.isArray(actions) || !actions.length) return "";
  const i = Math.max(0, ["en", "ko", "ja", "es", "zh"].indexOf(lang));
  const tr = (s) => s.split("|")[i];
  const copy = {
    access:
      "Restore access and recheck the response|접근 복구 후 응답 재확인|アクセス復旧後に応答を再確認|Restablece el acceso y verifica la respuesta|恢复访问并复查响应",
    index:
      "Remove unintended exclusions in all listed sources and recheck headers and HTML|각 출처의 의도치 않은 차단 해제 후 헤더와 HTML 재검사|意図しない除外を解除しヘッダーとHTMLを再確認|Quita exclusiones involuntarias y revisa cabeceras y HTML|移除意外屏蔽并复查响应头和 HTML",
    intent:
      "Confirm indexing intent and directive scope before editing|수정 전 색인 의도와 지시 대상 확인|変更前に索引の意図と対象を確認|Confirma la intención y el alcance antes de editar|修改前确认索引意图和范围",
    robots:
      "Review search bot policy and retest this path|검색 봇 정책 검토 후 같은 경로 재검사|検索ボットの方針とパスを再確認|Revisa la política de rastreo y prueba la ruta|检查搜索机器人策略并复测路径",
    canonical:
      "Align conflicting canonical URLs and check for a single target|대표 URL 충돌을 해소하고 대상이 하나인지 확인|正規URLを統一して再確認|Unifica las URL canónicas y verifica el destino|统一规范网址并复查目标",
    schema:
      "Repair JSON syntax and parse again|JSON 문법 수정 후 다시 파싱|JSON構文修正後に再解析|Corrige y vuelve a analizar el JSON|修复 JSON 语法后重新解析",
    properties:
      "Add verified required properties and validate again|확인된 필수 속성 추가 후 재검증|確認済みの必須項目を追加して再検証|Añade propiedades obligatorias verificadas y valida|补充已核实的必填属性并验证",
    title:
      "Add a descriptive title and verify the source|주제를 담은 제목 추가 후 원본 확인|内容を示すタイトルを追加しソースを確認|Añade un título descriptivo y verifica el código|添加描述性标题并检查源码",
    description:
      "Summarize the page and recheck the description|본문을 요약하고 설명 태그 재확인|本文を要約し説明タグを再確認|Resume la página y revisa la descripción|概括正文并复查描述标签",
  };
  const esc = (s) =>
    String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const rows = actions
    .filter((a) => a && Object.hasOwn(copy, a.id))
    .slice(0, 3)
    .map((a) => {
      const label =
        "P" +
        a.priority +
        " · " +
        tr(copy[a.id]) +
        " · " +
        tr(
          a.effort === 1
            ? "Low effort|난이도 하|難易度低|Esfuerzo bajo|难度低"
            : "Medium effort|난이도 중|難易度中|Esfuerzo medio|难度中",
        );
      const scope = Array.isArray(a.targets)
        ? " · " + a.targets.length + " URL · " + a.targets.slice(0, 3).join(", ")
        : "";
      if (plain) return label + scope;
      const evidence = Array.isArray(a.evidence) ? a.evidence.slice(0, 6).join(" · ") : "";
      return (
        "<li><strong>" +
        esc(label + scope) +
        "</strong><br><small>" +
        esc(evidence) +
        "</small>" +
        (a.draft ? "<pre style='white-space:pre-wrap'>" + esc(a.draft) + "</pre>" : "") +
        "</li>"
      );
    });
  if (!rows.length) return "";
  const title = tr(
    "Next steps · verify after editing|우선 조치 · 수정 후 검증|優先作業と再検証|Acciones y verificación|优先操作与复查",
  );
  return plain
    ? [title, ...rows].join("\n")
    : "<section class='card' style='overflow-wrap:anywhere'><h3>" +
        title +
        "</h3><ol>" +
        rows.join("") +
        "</ol></section>";
}
