import { mergeExternalSignals } from "./external-signals.mjs";

// CLI and MCP pass different readers to maintain their filesystem boundaries.
export async function mergeReportInputs(args, read) {
  const [audit, gsc, ga4, html, staticHtml] = await Promise.all(
    [args.auditReportPath, args.gscDataPath, args.ga4DataPath, args.renderedHtmlPath, args.staticHtmlPath]
      .map(path => path === undefined ? undefined : read(path)),
  );
  const report = audit === undefined ? args.report : JSON.parse(audit.replace(/^\uFEFF/, ""));
  return mergeExternalSignals({
    report, gsc: gsc ?? args.gsc, ga4: ga4 ?? args.ga4, ga4Origin: args.ga4Origin,
    rendered: html === undefined ? args.rendered : { url: args.renderedUrl, html, staticHtml },
  });
}
