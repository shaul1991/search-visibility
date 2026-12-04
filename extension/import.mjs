import { mountImportApp } from "./import-app.mjs";
import { mountRoadmapImport } from "./roadmap-import.mjs";

const root = document.getElementById("app");
mountImportApp(root);
mountRoadmapImport(root);
