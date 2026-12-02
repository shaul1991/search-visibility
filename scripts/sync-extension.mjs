// 확장은 extension/ 폴더만 단독으로 로드하므로 공용 모듈의 사본을 둔다.
// 원본(skills/seo-orchestrator/scripts/)을 고친 뒤 `npm run sync:extension`을 실행한다.
import { copyFile } from "node:fs/promises";
import { BROWSER_SOURCES } from "./browser-modules.mjs";

const root = new URL("../", import.meta.url);
for (const [name, source] of BROWSER_SOURCES) {
  await copyFile(new URL(source, root), new URL(`extension/${name}`, root));
}
console.log(`Copied ${BROWSER_SOURCES.size} shared modules into extension/`);
