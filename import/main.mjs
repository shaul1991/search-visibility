import { mountImportApp } from "./lib/import-app.mjs";
import { mountRoadmapImport } from "./lib/roadmap-import.mjs";

const root = document.getElementById("app");
mountImportApp(root, { homeHref: root.dataset.home });
mountRoadmapImport(root);
