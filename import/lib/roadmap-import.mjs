import { mountGeoGenerator } from "./generate-assets-ui.mjs";
import { mountCrawlerLogs } from "./crawler-logs-ui.mjs";
import { ROADMAP_COPY } from "./roadmap-copy.mjs";
import { mountExternalSignals } from "./external-signals-ui.mjs";

export function mountRoadmapImport(root) {
  const doc = root.ownerDocument;
  const lang = () => doc.documentElement.lang;
  const probe = doc.createElement("p");
  probe.className = "help";
  const drafts = doc.createElement("section");
  const logs = doc.createElement("section");
  const merge = doc.createElement("section");
  root.append(probe, drafts, logs, merge);
  const generator = mountGeoGenerator(drafts, { lang });
  mountCrawlerLogs(logs, { lang });
  mountExternalSignals(merge, { lang });
  function localize() {
    probe.textContent = (ROADMAP_COPY[lang()] ?? ROADMAP_COPY.en).probe;
    generator.renderLanguage();
  }
  localize();
  const observer = new doc.defaultView.MutationObserver(localize);
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ["lang"] });
}
