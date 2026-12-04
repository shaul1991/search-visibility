export const LLMS_STATUS_COPY = {
  en: {
    missing: "Optional file not published",
    forbidden: "Access denied. File existence unverified",
    unverified: "File existence unverified",
    fetchFailed: "Could not fetch. File existence unverified",
    checkAccess: "Check the HTTP response and any access restrictions before deciding whether to add these files.",
    addOptional: "Optional: list key pages in /llms.txt for tools that read it. Google Search does not use this file.",
  },
  ko: {
    missing: "선택 파일 미게시",
    forbidden: "접근 거부 · 파일 존재 여부 확인 불가",
    unverified: "파일 존재 여부 확인 불가",
    fetchFailed: "요청 실패 · 파일 존재 여부 확인 불가",
    checkAccess: "파일 추가를 판단하기 전에 HTTP 응답과 접근 제한 원인을 확인해 줘.",
    addOptional: "선택 사항: /llms.txt를 읽는 도구를 위해 핵심 페이지 목록을 제공할 수 있어. Google 검색은 이 파일을 사용하지 않아.",
  },
  ja: {
    missing: "任意ファイルは未公開",
    forbidden: "アクセス拒否。ファイルの有無は未確認",
    unverified: "ファイルの有無は未確認",
    fetchFailed: "取得に失敗。ファイルの有無は未確認",
    checkAccess: "ファイルを追加するか判断する前に、HTTP レスポンスとアクセス制限を確認してください。",
    addOptional: "任意: /llms.txt に対応するツール向けに主要ページを列挙できます。Google 検索はこのファイルを使用しません。",
  },
  es: {
    missing: "Archivo opcional sin publicar",
    forbidden: "Acceso denegado. No se pudo verificar si existe el archivo",
    unverified: "No se pudo verificar si existe el archivo",
    fetchFailed: "Error al acceder. No se pudo verificar si existe el archivo",
    checkAccess: "Revisa la respuesta HTTP y las restricciones de acceso antes de decidir si se deben añadir estos archivos.",
    addOptional: "Opcional: enumera las páginas clave en /llms.txt para las herramientas que lo leen. La Búsqueda de Google no utiliza este archivo.",
  },
  zh: {
    missing: "可选文件未发布",
    forbidden: "访问被拒绝，无法确认文件是否存在",
    unverified: "无法确认文件是否存在",
    fetchFailed: "请求失败，无法确认文件是否存在",
    checkAccess: "请先检查 HTTP 响应和访问限制，再决定是否添加这些文件。",
    addOptional: "可选：在 /llms.txt 中列出主要页面，供支持该文件的工具使用。Google 搜索不使用此文件。",
  },
};

export function llmsHttpFinding({ status, redirected }, lang) {
  if (status >= 200 && status < 300) return null;
  const copy = LLMS_STATUS_COPY[lang] ?? LLMS_STATUS_COPY.en;
  if (!status) return { missing: false, level: "INFO", detail: copy.fetchFailed };
  // A redirected 404 or 410 can indicate a broken destination.
  const missing = (status === 404 || status === 410) && !redirected;
  const message = missing ? copy.missing : status === 403 ? copy.forbidden : copy.unverified;
  return { missing, level: missing ? "INFO" : "WARN", detail: `HTTP ${status} · ${message}` };
}

export function localizeLlmsItems(items, files, lang) {
  return items.map(item => {
    if (item.category !== "llms") return item;
    const file = files.find(entry => entry.path === item.label);
    const finding = file && llmsHttpFinding(file, lang);
    return finding ? { ...item, detail: finding.detail } : item;
  });
}

export function llmsPromptLine(files, lang) {
  const copy = LLMS_STATUS_COPY[lang] ?? LLMS_STATUS_COPY.en;
  const unavailable = files.filter(file => !file.present);
  const unverified = unavailable.filter(file => !llmsHttpFinding(file, lang)?.missing);
  if (unverified.length) {
    const evidence = unverified.map(({ path, status }) => status ? `${path} (HTTP ${status})` : path);
    return `- ${copy.checkAccess} ${evidence.join(", ")}`;
  }
  return unavailable.length === 2 ? `- ${copy.addOptional}` : "";
}
