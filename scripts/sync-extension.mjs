// 확장은 extension/ 폴더만 단독으로 로드하므로 공용 판정 모듈의 사본을 둔다.
// 원본(skills/seo-orchestrator/scripts/)을 고친 뒤 `npm run sync:extension`을 실행한다.
import { copyFile } from "node:fs/promises";

export const SHARED_MODULES = ["robots.mjs", "index-status.mjs", "structured-data.mjs", "hreflang.mjs", "link-header.mjs", "canonical.mjs"];

const root = new URL("../", import.meta.url);
for (const name of SHARED_MODULES) {
  await copyFile(new URL(`skills/seo-orchestrator/scripts/${name}`, root), new URL(`extension/${name}`, root));
}
console.log(`Copied ${SHARED_MODULES.length} shared modules into extension/`);
