import { execFileSync } from "node:child_process";
import { readFile, realpath, mkdtemp, rm, writeFile } from "node:fs/promises";
import { resolve, relative, join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { reviewPage } from "./content-review.mjs";
import { parseHtml } from "./html.mjs";

// Only a single, unambiguous static head. Never execute project scripts from the input.
export function previewHead(page) {
  const original = page.html;
  const review = reviewPage(page);
  if (
    !review.edits.length ||
    (original.match(/<head\s*>/gi) || []).length !== 1 ||
    (original.match(/<\/head\s*>/gi) || []).length !== 1 ||
    /<template\b|<!--|<%|\{\{/i.test(original)
  )
    throw new Error("Expected one unambiguous static HTML head");
  let html = original;
  for (const edit of review.edits) {
    const pattern =
      edit.field === "title"
        ? /<title\s*>[^<]*<\/title\s*>/gi
        : /<meta\s+name=["']description["']\s+content=(?:"[^"]*"|'[^']*')\s*\/?>/gi;
    const matches = html.match(pattern) || [];
    if (
      matches.length &&
      (html.indexOf(matches[0]) < html.search(/<head\s*>/i) ||
        html.indexOf(matches[0]) > html.search(/<\/head\s*>/i))
    )
      throw new Error("Expected metadata in head");
    if (matches.length !== Number(edit.before !== null)) throw new Error("Ambiguous source mapping");
    if (matches.length) html = html.replace(pattern, () => edit.html);
    else html = html.replace(/<\/head\s*>/i, (close) => edit.html + "\n" + close);
  }
  const parsed = parseHtml(html);
  for (const edit of review.edits) {
    const actual = edit.field === "title" ? parsed.title : parsed.meta.description;
    if (actual !== edit.after) throw new Error("Metadata verification failed");
  }
  return { html, edits: review.edits };
}

export async function reviewPr(file, url, approval) {
  const run = (bin, args, cwd) =>
    execFileSync(bin, args, { cwd, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }).trimEnd();
  const git = (...args) => run("git", args);
  const root = git("rev-parse", "--show-toplevel");
  const path = relative(root, await realpath(file));
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9_./-]*\.html?$/.test(path) || path.startsWith("../"))
    throw new Error("Tracked static HTML only");
  git("-C", root, "ls-files", "--error-unmatch", "--", path);
  const head = git("rev-parse", "HEAD");
  const base = git("symbolic-ref", "--short", "HEAD");
  const remote = git("remote", "get-url", "--push", "--all", "origin");
  if (remote !== git("remote", "get-url", "origin")) throw new Error("Use one matching GitHub remote");
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(remote);
  if (!match) throw new Error("Expected GitHub origin");
  const repo = match[1];
  const pageUrl = new URL(url);
  if (pageUrl.search || pageUrl.hash || pageUrl.username || pageUrl.password)
    throw new Error("Use a public URL without parameters");
  const source = await readFile(file, "utf8");
  if (git("-C", root, "status", "--porcelain", "--", path))
    throw new Error("Commit source changes before preview");
  const { html, edits } = previewHead({ url, html: source });
  const key = createHash("sha256")
    .update(JSON.stringify([repo, base, head, path, pageUrl.href, source, html]))
    .digest("hex");
  const branch = "visibility/" + key.slice(0, 12);
  const temp = await realpath(await mkdtemp(join(tmpdir(), "visibility-pr-")));
  let created = false;
  try {
    git("worktree", "add", "--detach", temp, head);
    created = true;
    const target = resolve(temp, path);
    if ((await realpath(target)) !== target || (await readFile(target, "utf8")) !== source)
      throw new Error("Source changed");
    await writeFile(target, html);
    const diff = git("-C", temp, "diff", "--", path);
    if (!diff) throw new Error("Empty patch");
    if (!approval) return { repo, base, head, branch, path, url: pageUrl.href, edits, diff, approval: key };
    if (approval !== key) throw new Error("Preview changed. Review again.");
    if (git("ls-remote", "--heads", "origin", "refs/heads/" + base).split(/\s/)[0] !== head)
      throw new Error("Base branch changed");
    const title = "Review metadata for " + path;
    git("-C", temp, "add", "--", path);
    git("-C", temp, "commit", "-m", title);
    git("-C", temp, "push", "origin", "HEAD:refs/heads/" + branch);
    const body = [
      "Page: " + pageUrl.href,
      "Verified by re-parsing the proposed static HTML.",
      "Review accuracy and run site tests before merging. Revert this commit to restore metadata.",
      "```json",
      JSON.stringify(edits, null, 2),
      "```",
    ].join("\n");
    return {
      branch,
      pr: run(
        "gh",
        [
          "pr",
          "create",
          "--repo",
          repo,
          "--base",
          base,
          "--head",
          branch,
          "--draft",
          "--title",
          title,
          "--body",
          body,
        ],
        temp,
      ),
    };
  } finally {
    if (created) git("worktree", "remove", "--force", temp);
    else await rm(temp, { recursive: true, force: true });
  }
}
