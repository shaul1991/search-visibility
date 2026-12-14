const origins = new Set(["https://search-visibility.js.org", "https://search-visibility-web.shaul1991.workers.dev"]);
const kinds = new Set(["visit", "start", "complete", "failed", "json", "html", "prompt", "github"]);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// 시작과 결과에 같은 키를 써서 재시도와 네트워크 순서 역전에도 한 건으로 센다.
export const recordUsage = `INSERT INTO usage_events(event_id, visitor, kind) VALUES (?, ?, ?)
  ON CONFLICT(event_id) DO UPDATE SET kind=excluded.kind
  WHERE usage_events.visitor=excluded.visitor AND usage_events.kind='start'
    AND excluded.kind IN ('complete','failed')`;

export async function collectUsage(request, env) {
  const origin = request.headers.get("Origin");
  const reply = status => new Response(null, { status, headers: {
    "Cache-Control": "no-store", "Vary": "Origin",
    ...(origins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  } });
  if (request.method !== "POST") return reply(405);
  if (!origins.has(origin) || new URL(request.url).search) return reply(403);
  const ua = request.headers.get("User-Agent") || "";
  if (!ua || /bot|spider|crawler|headless|curl|wget|lighthouse|playwright|puppeteer/i.test(ua)
      || request.headers.get("DNT") === "1" || request.headers.get("Sec-GPC") === "1"
      || request.cf?.botManagement?.verifiedBot) return reply(204);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "text/plain"
      || request.headers.has("Content-Encoding")
      || !/^[1-9][0-9]?$/.test(request.headers.get("Content-Length"))) return reply(400);
  const fields = (await request.text()).split(":");
  const [kind, visitor, id] = fields;
  if (fields.length !== 3 || !kinds.has(kind) || !uuid.test(visitor) || !uuid.test(id)) return reply(400);
  try {
    if (env.USAGE_LIMIT && !(await env.USAGE_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || visitor })).success) return reply(429);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(visitor));
    const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    await env.USAGE_DB.prepare(recordUsage).bind(id, hash, kind).run();
    return reply(204);
  } catch {
    return reply(503);
  }
}

// Worker HTML과 Pages에서 같은 함수를 직렬화해 사용한다. 외부 모듈 의존성 금지.
export function usageClient() {
  const key = "sv_usage_v1";
  const toggle = document.getElementById("usage-opt");
  const skip = navigator.webdriver || navigator.doNotTrack === "1" || navigator.globalPrivacyControl
    || new URLSearchParams(location.search).get("metrics") === "off";
  const endpoint = location.origin === "https://search-visibility.js.org"
    ? "https://search-visibility-web.shaul1991.workers.dev/api/usage" : "/api/usage";
  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      if (value?.until > Date.now() && typeof value.id === "string") return value.id;
      if (value) localStorage.removeItem(key);
    } catch {}
    return null;
  }
  function send(kind, attempt) {
    try {
      if (skip || !toggle.checked) return;
      const visitor = read();
      if (!visitor) { toggle.checked = false; return; }
      if (attempt && attempt.visitor !== visitor) return;
      const id = attempt?.id || crypto.randomUUID();
      fetch(endpoint, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        keepalive: true, body: [kind, visitor, id].join(":") }).catch(() => {});
      return { id, visitor };
    } catch {}
  }
  function eligible(value) {
    try {
      const host = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value).hostname.replace(/^www\./, "").replace(/\.$/, "");
      return !/^(example\.(com|net|org)|localhost|127\.0\.0\.1|ai-team\.shaul\.kr|byo-ui\.io|search-visibility\.js\.org|search-visibility-web\.shaul1991\.workers\.dev)$|\.(test|example|invalid|localhost)$/.test(host);
    } catch { return false; }
  }
  if (toggle) {
    toggle.checked = !!read();
    toggle.disabled = !!skip && !toggle.checked;
    toggle.addEventListener("change", () => {
      try {
        if (!toggle.checked) {
          localStorage.removeItem(key);
          toggle.disabled = !!skip;
          return;
        }
        if (!skip) localStorage.setItem(key, JSON.stringify({ id: crypto.randomUUID(), until: Date.now() + 30 * 86400000 }));
        send("visit");
      } catch { toggle.checked = false; toggle.disabled = true; }
    });
    if (!skip) send("visit");
  }
  document.querySelectorAll('a[href="https://github.com/shaul1991/search-visibility"]').forEach(link => {
    const click = e => { if (e.isTrusted && e.button <= 1) send("github"); };
    link.addEventListener("click", click);
    link.addEventListener("auxclick", click);
  });
  return { send, eligible };
}
