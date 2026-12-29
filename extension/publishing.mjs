// Source snippets are review drafts. Encode values for the target language.
export function snippets(edits) {
  if (!edits.length) return {};
  const data = Object.fromEntries(edits.map((e) => [e.field, e.after]));
  const js = JSON.stringify(data).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");
  const html = edits.map((e) => e.html).join("\n");
  const jsx = edits
    .map((e) =>
      e.field === "title"
        ? "<title>{" + JSON.stringify(e.after) + "}</title>"
        : '<meta name="description" content={' + JSON.stringify(e.after) + "} />",
    )
    .join("\n");
  const template = html.replaceAll("{", "&#123;").replaceAll("}", "&#125;");
  const php = (text) => "'" + text.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
  const wordpress =
    "// Set VISIBILITY_PAGE_ID to this page ID before enabling.\n" +
    edits
      .map((e) =>
        e.field === "title"
          ? "add_filter('pre_get_document_title', static function ($title) { return defined('VISIBILITY_PAGE_ID') && is_page(VISIBILITY_PAGE_ID) ? " +
            php(e.after) +
            " : $title; });"
          : "add_action('wp_head', static function () { if (defined('VISIBILITY_PAGE_ID') && is_page(VISIBILITY_PAGE_ID)) echo " +
            php(e.html) +
            "; });",
      )
      .join("\n");
  return {
    html,
    react: "<>\n" + jsx + "\n</>",
    nextjs: "export const metadata = " + js + ";",
    vue:
      "useHead({" +
      (data.title ? "title: " + JSON.stringify(data.title).replaceAll("<", "\\u003c") + "," : "") +
      (data.description
        ? "meta: [{ name: 'description', content: " +
          JSON.stringify(data.description).replaceAll("<", "\\u003c") +
          " }]"
        : "") +
      "});",
    nuxt: "useSeoMeta(" + js + ");",
    astro: "<head>\n" + template + "\n</head>",
    sveltekit: "<svelte:head>\n" + template + "\n</svelte:head>",
    wordpress,
  };
}

export function attribution(rows = []) {
  return rows.map(({ engine, landing, sessions, convertedSessions }) => {
    if (
      typeof engine !== "string" ||
      typeof landing !== "string" ||
      !engine ||
      !landing ||
      ![sessions, convertedSessions].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      convertedSessions > sessions
    )
      throw new Error("conversions");
    return { engine, landing, sessions, convertedSessions, rate: sessions ? convertedSessions / sessions : null };
  });
}
