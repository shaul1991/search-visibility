import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { buildMonitorWorkflow } from "../skills/seo-orchestrator/scripts/monitor-template.mjs";
import { buildMonitorWorkflow as extensionBuildMonitorWorkflow } from "../extension/monitor-template.mjs";
import { VERSION } from "../skills/seo-orchestrator/scripts/version.mjs";
import worker from "../web/worker.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = join(root, "skills/seo-orchestrator/scripts/visibility.mjs");
const demo = join(root, "examples/demo/config.json");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const LANGS = ["en", "ko", "ja", "es", "zh"];
const SAFE_DEFAULT_URL = /^ {10}SEARCH_VISIBILITY_DEFAULT_URL: "https?:\/\/[A-Za-z0-9._~%:/\-[\]+,;=@!*()]+"$/;

// Inputs that must never change the YAML structure or reach the shell as code.
const HOSTILE_URLS = [
  "https://evil.example/x\n  jobs: {}",
  "https://evil.example/x\u0085jobs: {a: b}",
  "https://evil.example/${{ secrets.OPENAI_API_KEY }}",
  'https://evil.example/a"b: c',
  "https://evil.example/a'b",
  "https://evil.example/`id`",
  "https://evil.example/$(id)",
  "https://evil.example/a b",
  "https://user:SECRETPASS@evil.example/",
  "https://evil.example/?token=SECRET123",
  "https://evil.example/#access_token=SECRET456",
  "https://evil.example/\u0001x",
  "https://evil.example/\u2028x",
  "https://evil.example/a\\b",
  "https://evil.example/${HOME}",
  "javascript:alert(1)",
];

function cleanEnv(extra = {}) {
  const env = { ...process.env };
  delete env.LC_ALL;
  delete env.LC_MESSAGES;
  delete env.LANG;
  return { ...env, ...extra };
}

function run(cwd, args, env = { LANG: "en_US.UTF-8" }) {
  return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", timeout: 30000, env: cleanEnv(env) });
}

function tempDir(t, prefix) {
  // The CLI prints paths from process.cwd(), which resolves symlinked temp folders.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function job(yaml, name) {
  const start = yaml.indexOf(`\n  ${name}:\n`);
  assert.ok(start >= 0, `missing job ${name}`);
  const rest = yaml.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

const steps = section => section.split(/\n {6}- /).slice(1);
const secretsIn = text => [...text.matchAll(/\$\{\{ secrets\.([A-Z_]+) \}\}/g)].map(match => match[1]).sort();
const withoutDefaultUrl = yaml => yaml.split("\n").filter(line => !line.includes("SEARCH_VISIBILITY_DEFAULT_URL: \"")).join("\n");

function findActionlint() {
  for (const candidate of [process.env.ACTIONLINT, "/opt/homebrew/bin/actionlint", "actionlint"].filter(Boolean)) {
    const probe = spawnSync(candidate, ["-version"], { encoding: "utf8" });
    if (probe.status === 0) return candidate;
  }
  return null;
}

test("release literals: version.mjs and the monitor template pin the package.json version", () => {
  const hint = "Release checklist: set VERSION in skills/seo-orchestrator/scripts/version.mjs and both version literals in monitor-template.mjs to package.json version";
  assert.equal(VERSION, pkg.version, hint);
  const source = buildMonitorWorkflow.toString();
  assert.equal(source.match(/version = "([^"]+)"/)?.[1], pkg.version, hint);
  for (const options of [{}, { version: "latest" }, { version: "1.2" }, { version: "1.2.3 && curl evil" }, { version: "1.2.3\n" }, { version: null }]) {
    const yaml = buildMonitorWorkflow(options);
    const commands = yaml.match(/npx [^\n]*/g);
    assert.equal(commands.length, 3, JSON.stringify(options));
    for (const command of commands) assert.ok(command.startsWith(`npx --yes search-visibility@${pkg.version} `), `${hint}: ${command}`);
  }
  const prerelease = buildMonitorWorkflow({ version: "2.0.0-beta.1" });
  assert.equal(prerelease.match(/search-visibility@2\.0\.0-beta\.1 /g).length, 3);
});

test("monitor workflow separates the read-only audit from the write-only commit job", () => {
  const yaml = buildMonitorWorkflow({ url: "https://example.com/shop", lang: "en" });
  assert.match(yaml, /\npermissions:\n {2}contents: read\n/);
  assert.match(yaml, /\nconcurrency:\n {2}group: search-visibility-monitor\n {2}cancel-in-progress: false\n/);
  assert.doesNotMatch(yaml.slice(0, yaml.indexOf("\njobs:")), /contents: write/);

  const audit = job(yaml, "audit");
  assert.match(audit, /\n {4}permissions:\n {6}contents: read\n/);
  const [checkout, setup, auditStep, probe, dashboard, upload, ...extra] = steps(audit);
  assert.equal(extra.length, 0);
  assert.match(checkout, /^uses: actions\/checkout@v6\n {8}with:\n {10}persist-credentials: false$/);
  assert.match(setup, /^uses: actions\/setup-node@v6\n {8}with:\n {10}node-version: 24$/);
  assert.match(auditStep, /^name: Audit\n/);
  assert.deepEqual(secretsIn(auditStep), ["DISCORD_WEBHOOK_URL", "SLACK_WEBHOOK_URL"]);
  assert.match(auditStep, /SEARCH_VISIBILITY_URL: \$\{\{ vars\.SEARCH_VISIBILITY_URL \}\}/);
  assert.ok(auditStep.includes('URL="${SEARCH_VISIBILITY_URL:-${SEARCH_VISIBILITY_DEFAULT_URL:-}}"'));
  assert.match(auditStep, /Settings → Secrets and variables → Actions → Variables/);
  assert.match(auditStep, /exit 2/);
  assert.match(probe, /^name: AI probe\n {8}if: hashFiles\('prompts\.json'\) != ''\n {8}continue-on-error: true\n/);
  assert.deepEqual(secretsIn(probe), ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "PERPLEXITY_API_KEY"]);
  assert.doesNotMatch(probe, /WEBHOOK|SEARCH_VISIBILITY_URL/);
  assert.match(dashboard, /^name: Dashboard\n/);
  assert.deepEqual(secretsIn(dashboard), []);
  assert.doesNotMatch(dashboard, /\benv:/);
  assert.ok(dashboard.includes("mapfile -t HISTORY < <(find reports/history -mindepth 2 -maxdepth 2 -name report.json | sort | tail -n 10)"));
  assert.doesNotMatch(yaml, /\bls\b -|HISTORY=\(\$\(/);
  assert.match(upload, /^uses: actions\/upload-artifact@v7\n {8}with:\n {10}name: search-visibility-reports\n {10}path: reports\/\n/);
  assert.match(upload, /retention-days: 1\n/);

  const commit = job(yaml, "commit");
  assert.match(commit, /\n {4}needs: audit\n/);
  assert.match(commit, /\n {4}permissions:\n {6}contents: write\n/);
  const [commitCheckout, download, commitStep, ...commitExtra] = steps(commit);
  assert.equal(commitExtra.length, 0);
  assert.equal(commitCheckout.trim(), "uses: actions/checkout@v6");
  assert.match(download, /^uses: actions\/download-artifact@v8\n {8}with:\n {10}name: search-visibility-reports\n {10}path: reports$/);
  assert.match(commitStep, /github-actions\[bot\]/);
  assert.match(commitStep, /if ! git push; then\n.*Workflow permissions.*\n {12}exit 1/);
  assert.deepEqual(secretsIn(commit), []);
  assert.doesNotMatch(commit, /npx/);
  assert.equal(secretsIn(yaml).length, 6);
});

test("the default audit URL keeps only origin and path and never enters a run script", () => {
  const yaml = buildMonitorWorkflow({ url: " https://user:pw@Example.COM:8443/shop/a b?token=SECRET#frag ", lang: "en" });
  const lines = yaml.split("\n").filter(line => line.includes("example.com"));
  assert.deepEqual(lines, ['          SEARCH_VISIBILITY_DEFAULT_URL: "https://example.com:8443/shop/a%20b"']);
  assert.doesNotMatch(yaml, /SECRET|pw@|frag/);
  for (const url of ["", "not a url", "ftp://example.com/", "file:///etc/passwd"]) {
    assert.doesNotMatch(buildMonitorWorkflow({ url }), /SEARCH_VISIBILITY_DEFAULT_URL: "/, url);
  }
  // Safe characters such as IPv6 brackets and sub-delimiters are kept.
  assert.match(buildMonitorWorkflow({ url: "http://[::1]:8080/a,b;c=d@e!f*(g)+h~i" }),
    /SEARCH_VISIBILITY_DEFAULT_URL: "http:\/\/\[::1\]:8080\/a,b;c=d@e!f\*\(g\)\+h~i"/);
});

test("hostile URLs cannot change the workflow structure or the shell scripts", () => {
  for (const lang of LANGS) {
    const baseline = buildMonitorWorkflow({ lang });
    const expressions = baseline.match(/\$\{\{/g).length;
    for (const url of HOSTILE_URLS) {
      const yaml = buildMonitorWorkflow({ url, lang });
      const label = `${lang} ${JSON.stringify(url)}`;
      assert.equal(withoutDefaultUrl(yaml), baseline, label);
      const added = yaml.split("\n").filter(line => line.includes("SEARCH_VISIBILITY_DEFAULT_URL: \""));
      assert.ok(added.length <= 1, label);
      for (const line of added) assert.match(line, SAFE_DEFAULT_URL, label);
      assert.equal(yaml.match(/\$\{\{/g).length, expressions, label);
      assert.doesNotMatch(yaml, /[\u0000-\u0008\u000b-\u001f\u007f\u0085\u2028\u2029]/, label);
      assert.doesNotMatch(yaml, /SECRET123|SECRET456|SECRETPASS|evil\.example\/\$|evil\.example\/a'/, label);
    }
  }
  assert.match(buildMonitorWorkflow({ url: "https://user:SECRETPASS@evil.example/" }), /SEARCH_VISIBILITY_DEFAULT_URL: "https:\/\/evil\.example\/"/);
  assert.match(buildMonitorWorkflow({ url: "https://evil.example/?token=SECRET123" }), /SEARCH_VISIBILITY_DEFAULT_URL: "https:\/\/evil\.example\/"/);
  // Path characters that WHATWG URL leaves raw are percent-encoded instead of dropping the default.
  assert.match(buildMonitorWorkflow({ url: "https://evil.example/$(id)" }), /SEARCH_VISIBILITY_DEFAULT_URL: "https:\/\/evil\.example\/%24\(id\)"\n/);
  assert.match(buildMonitorWorkflow({ url: "https://evil.example/${{ secrets.OPENAI_API_KEY }}" }),
    /SEARCH_VISIBILITY_DEFAULT_URL: "https:\/\/evil\.example\/%24%7B%7B%20secrets\.OPENAI_API_KEY%20%7D%7D"\n/);
});

test("path characters outside the safe set are percent-encoded so the default URL survives", () => {
  const cases = {
    "https://example.com/O'Reilly/books": "https://example.com/O%27Reilly/books",
    "https://example.com/a|b^c&d$e": "https://example.com/a%7Cb%5Ec%26d%24e",
    "https://example.com/caf\u00e9": "https://example.com/caf%C3%A9",
    "https://example.com/100%": "https://example.com/100%",
  };
  for (const [url, expected] of Object.entries(cases)) {
    for (const lang of LANGS) {
      const yaml = buildMonitorWorkflow({ url, lang });
      const line = yaml.split("\n").find(text => text.includes("SEARCH_VISIBILITY_DEFAULT_URL: \""));
      assert.equal(line, `          SEARCH_VISIBILITY_DEFAULT_URL: "${expected}"`, `${lang} ${url}`);
      assert.match(line, SAFE_DEFAULT_URL);
      assert.equal(withoutDefaultUrl(yaml), buildMonitorWorkflow({ lang }));
    }
    // The encoded URL names the same path once decoded.
    if (!url.endsWith("%")) assert.equal(decodeURIComponent(new URL(expected).pathname), decodeURIComponent(new URL(url).pathname), url);
  }
  // A host cannot be percent-encoded, so a host with such characters still leaves no default.
  for (const url of ["https://exa$mple.com/", "https://ex'ample.com/", "https://a&b.example/"]) {
    assert.doesNotMatch(buildMonitorWorkflow({ url }), /SEARCH_VISIBILITY_DEFAULT_URL: "/, url);
  }
});

test("report language is en or ko, schedules are validated and comments explain setup", () => {
  for (const lang of LANGS.concat(["xx", undefined])) {
    const yaml = buildMonitorWorkflow({ lang });
    const expected = lang === "ko" ? "ko" : "en";
    assert.equal(yaml.match(/--lang (\w+)/g).length, 3, String(lang));
    assert.ok(yaml.match(/--lang (\w+)/g).every(flag => flag === `--lang ${expected}`), String(lang));
    assert.match(yaml, expected === "ko" ? /보고서 언어는 en 또는 ko만 지원합니다/ : /Report language: en or ko only/);
    assert.match(yaml, /SEARCH_VISIBILITY_URL/);
    for (const name of ["SLACK_WEBHOOK_URL", "DISCORD_WEBHOOK_URL", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "PERPLEXITY_API_KEY", "prompts.json", "Run workflow", "403", "Workflow permissions"]) {
      assert.ok(yaml.split("\nname:")[0].includes(name), `${lang} header: ${name}`);
    }
  }
  assert.match(buildMonitorWorkflow({ schedule: "*/15 3 * * 1-5" }), /cron: "\*\/15 3 \* \* 1-5"/);
  for (const schedule of ["0 0 * * 1\n0 0 * * 2", "0 0 * * 1\" ; x", "0 0 * *", "0\t0 * * 1", "a b c d e"]) {
    assert.match(buildMonitorWorkflow({ schedule }), /cron: "0 0 \* \* 1"\n/, JSON.stringify(schedule));
  }
});

test("buildMonitorWorkflow is self-contained for the web page and the extension copy", async () => {
  const source = buildMonitorWorkflow.toString();
  // Named inner functions get bundler helpers (__name) that the inlined page does not define.
  assert.doesNotMatch(source.slice("function".length), /\bfunction\b|=>/);
  const isolated = vm.runInNewContext(`(${source})`, { URL });
  for (const options of [{}, { url: "https://user:pw@example.com/a?b#c", lang: "ko" }, ...HOSTILE_URLS.map(url => ({ url, lang: "ja" })), { version: "2.0.0", schedule: "5 4 * * 0" }]) {
    assert.equal(isolated(options), buildMonitorWorkflow(options), JSON.stringify(options));
    assert.equal(extensionBuildMonitorWorkflow(options), buildMonitorWorkflow(options));
  }
  assert.equal(readFileSync(join(root, "extension/monitor-template.mjs"), "utf8"), readFileSync(join(root, "skills/seo-orchestrator/scripts/monitor-template.mjs"), "utf8"));
  const page = await (await worker.fetch(new Request("https://search-visibility.js.org/"))).text();
  assert.ok(page.includes(source), "the web page inlines the current buildMonitorWorkflow");
});

const actionlint = findActionlint();
// CI can set SEARCH_VISIBILITY_REQUIRE_ACTIONLINT=1 (and ACTIONLINT=<path>) so a missing linter fails instead of skipping.
const requireActionlint = process.env.SEARCH_VISIBILITY_REQUIRE_ACTIONLINT === "1";
test("every generated monitor workflow passes actionlint with shellcheck", { skip: actionlint || requireActionlint ? false : "actionlint is not installed", timeout: 120000 }, t => {
  assert.ok(actionlint, "SEARCH_VISIBILITY_REQUIRE_ACTIONLINT=1 but actionlint was not found (set ACTIONLINT or add it to PATH)");
  const dir = tempDir(t, "sv-actionlint-");
  const workflows = join(dir, ".github", "workflows");
  mkdirSync(workflows, { recursive: true });
  const files = [];
  for (const lang of LANGS) {
    for (const [index, url] of ["", "https://example.com/shop", "https://example.com/O'Reilly/a|b^c&d$e", ...HOSTILE_URLS].entries()) {
      const file = join(workflows, `monitor-${lang}-${index}.yml`);
      writeFileSync(file, buildMonitorWorkflow({ url, lang }));
      files.push(file);
    }
  }
  const result = spawnSync(actionlint, ["-color=false", ...files], { cwd: dir, encoding: "utf8", timeout: 110000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout.trim(), "");
  assert.equal(files.length, LANGS.length * (HOSTILE_URLS.length + 3));
});

test("running without input prints an npx quick start in the environment language and keeps exit 2", t => {
  const cwd = tempDir(t, "sv-quickstart-");
  const english = run(cwd, [], { LANG: "en_US.UTF-8" });
  assert.equal(english.status, 2);
  assert.equal(english.stdout, "");
  for (const text of ["Quick start", "npx -y search-visibility https://example.com --lang en", "npx -y search-visibility mcp --lang en",
    "--init-monitor", "--help", "npx -y search-visibility --version", `search-visibility ${VERSION}`]) {
    assert.ok(english.stderr.includes(text), text);
  }
  assert.doesNotMatch(english.stderr, /[가-힣]|node visibility\.mjs/);

  const korean = run(cwd, [], { LANG: "ko_KR.UTF-8" });
  assert.equal(korean.status, 2);
  assert.match(korean.stderr, /빠른 시작/);
  assert.ok(korean.stderr.includes("npx -y search-visibility https://example.com --lang ko"));
  assert.match(run(cwd, [], { LANG: "ko_KR.UTF-8", LC_ALL: "en_US.UTF-8" }).stderr, /^search-visibility .*\n\nQuick start:/);
  assert.match(run(cwd, [], { LANG: "C.UTF-8", LC_MESSAGES: "ko_KR.UTF-8" }).stderr, /빠른 시작/);
  assert.match(run(cwd, [], {}).stderr, /Quick start/);
  assert.match(run(cwd, ["--lang", "ko"], { LANG: "en_US.UTF-8" }).stderr, /빠른 시작/);
  assert.match(run(cwd, ["--lang", "en"], { LANG: "ko_KR.UTF-8" }).stderr, /Quick start/);
  assert.equal(run(cwd, ["--lang", "de"]).status, 2);
});

test("--version and -v print the release version regardless of the install form", t => {
  const cwd = tempDir(t, "sv-version-");
  for (const args of [["--version"], ["-v"], ["--version", "--lang", "ko"]]) {
    const result = run(cwd, args);
    assert.equal(result.status, 0, args.join(" "));
    assert.equal(result.stdout, `${VERSION}\n`);
    assert.equal(result.stderr, "");
  }
});

test("--help documents --version, --init-monitor --url and the white-label options with the npm program name", t => {
  const cwd = tempDir(t, "sv-help-");
  for (const lang of ["en", "ko"]) {
    const { stdout, status } = run(cwd, ["--help", "--lang", lang]);
    assert.equal(status, 0);
    for (const text of ["search-visibility --version", lang === "ko" ? "--version(-v)" : "--version (-v)",
      "search-visibility --init-monitor [--url <URL>] [--lang en|ko]", "--brand-name", "--brand-logo <https URL>", "--accent-color <#hex>", "A4", "PDF", "SEARCH_VISIBILITY_URL",
      `search-visibility@${VERSION}`, "npx -y search-visibility https://example.com"]) {
      assert.ok(stdout.includes(text), `${lang}: ${text}`);
    }
    // The --url form accepts the white-label options too (COR2-5).
    assert.match(stdout, /search-visibility --url <URL> [^\n]*\[--brand-name <[^>]+>\] \[--brand-logo <https URL>\] \[--accent-color <#hex>\]/, lang);
    assert.doesNotMatch(stdout, /node visibility\.mjs/);
  }
  // Without --lang, --help follows LC_ALL > LC_MESSAGES > LANG like a run without input.
  assert.match(run(cwd, ["--help"], { LANG: "en_US.UTF-8" }).stdout, /^Usage: search-visibility /);
  assert.match(run(cwd, ["-h"], { LANG: "en_US.UTF-8" }).stdout, /^Usage: search-visibility /);
  assert.match(run(cwd, ["--help"], {}).stdout, /^Usage: search-visibility /);
  assert.match(run(cwd, ["--help"], { LANG: "ko_KR.UTF-8" }).stdout, /^사용법: search-visibility /);
  assert.match(run(cwd, ["--help"], { LANG: "ko_KR.UTF-8", LC_ALL: "en_US.UTF-8" }).stdout, /^Usage: /);
  assert.match(run(cwd, ["--help", "--lang", "ko"], { LANG: "en_US.UTF-8" }).stdout, /^사용법: /);
  assert.equal(run(cwd, ["--help", "--lang", "de"]).status, 2);
});

test("--init-monitor writes the URL default, prints next steps in the workflow language and warns outside a git root", t => {
  const repo = tempDir(t, "sv-init-monitor-");
  mkdirSync(join(repo, ".git"));
  const first = run(repo, ["--init-monitor", "--url", "https://user:pw@example.com/shop?token=SECRET#frag", "--lang", "en"]);
  assert.equal(first.status, 0, first.stderr);
  const file = join(repo, ".github/workflows/search-visibility-monitor.yml");
  // stdout keeps the 1.10.0 contract (the created path only); the guidance goes to stderr.
  assert.equal(first.stdout, `${file}\n`);
  for (const text of ["Next steps", "SEARCH_VISIBILITY_URL", "Settings → Secrets and variables → Actions → Variables", "SLACK_WEBHOOK_URL", "DISCORD_WEBHOOK_URL",
    "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "PERPLEXITY_API_KEY", "prompts.json", "Run workflow", "403", "Workflow permissions",
    "Without it the workflow audits https://example.com/shop.", "reports/dashboard/index.html"]) {
    assert.ok(first.stderr.includes(text), text);
  }
  assert.match(first.stderr, /credentials, query and fragment/);
  assert.doesNotMatch(first.stderr, /git repository root/);
  const yaml = readFileSync(file, "utf8");
  assert.equal(yaml, buildMonitorWorkflow({ url: "https://example.com/shop", lang: "en" }));
  assert.doesNotMatch(yaml, /SECRET|pw@|frag/);

  const again = run(repo, ["--init-monitor", "--lang", "en"]);
  assert.equal(again.status, 2);
  assert.match(again.stderr, /already exists/);
  assert.equal(readFileSync(file, "utf8"), yaml);

  // Without --lang the guidance and the workflow follow the same environment locale.
  const korean = join(repo, "ko");
  mkdirSync(join(korean, ".git"), { recursive: true });
  const ko = run(korean, ["--init-monitor"], { LANG: "ko_KR.UTF-8" });
  assert.equal(ko.status, 0, ko.stderr);
  assert.equal(ko.stdout, `${join(korean, ".github/workflows/search-visibility-monitor.yml")}\n`);
  assert.match(ko.stderr, /다음 단계/);
  assert.match(ko.stderr, /저장소 변수 SEARCH_VISIBILITY_URL/);
  const koYaml = readFileSync(join(korean, ".github/workflows/search-visibility-monitor.yml"), "utf8");
  assert.equal(koYaml.match(/--lang ko/g).length, 3);
  assert.doesNotMatch(koYaml, /SEARCH_VISIBILITY_DEFAULT_URL: "/);
  assert.match(run(korean, ["--init-monitor"], { LANG: "ko_KR.UTF-8" }).stderr, /기존 모니터링 워크플로를 유지했습니다/);
  const english = join(repo, "en");
  mkdirSync(join(english, ".git"), { recursive: true });
  assert.equal(run(english, ["--init-monitor"], { LANG: "en_US.UTF-8" }).status, 0);
  assert.equal(readFileSync(join(english, ".github/workflows/search-visibility-monitor.yml"), "utf8").match(/--lang en/g).length, 3);

  const subfolder = join(repo, "packages", "web");
  mkdirSync(subfolder, { recursive: true });
  const nested = run(subfolder, ["--init-monitor", "--lang", "en"]);
  assert.equal(nested.status, 0);
  assert.match(nested.stderr, /not a git repository root \(no \.git\)/);
  assert.ok(existsSync(join(subfolder, ".github/workflows/search-visibility-monitor.yml")));
  const nestedCi = run(subfolder, ["--init-ci", "--lang", "en"]);
  assert.equal(nestedCi.status, 0);
  assert.match(nestedCi.stderr, /not a git repository root/);
  // --init-ci follows the environment locale without --lang, like --init-monitor.
  const ciEnglish = join(repo, "ci-en");
  mkdirSync(ciEnglish);
  const ciEn = run(ciEnglish, ["--init-ci"], { LANG: "en_US.UTF-8" });
  assert.equal(ciEn.status, 0, ciEn.stderr);
  assert.equal(ciEn.stdout, `${join(ciEnglish, ".github/workflows/search-visibility.yml")}\n`);
  assert.match(ciEn.stderr, /^Warning: the current folder is not a git repository root/);
  assert.doesNotMatch(ciEn.stderr, /[가-힣]/);
  const ciAgain = run(ciEnglish, ["--init-ci"], { LANG: "en_US.UTF-8" });
  assert.equal(ciAgain.status, 2);
  assert.match(ciAgain.stderr, /The CI workflow already exists\./);
  assert.doesNotMatch(ciAgain.stderr, /[가-힣]/);
  const ciKorean = join(repo, "ci-ko");
  mkdirSync(ciKorean);
  assert.match(run(ciKorean, ["--init-ci"], { LANG: "ko_KR.UTF-8" }).stderr, /^경고: 현재 폴더는 git 저장소 최상위가 아닙니다/);

  const unsafe = join(repo, "unsafe");
  mkdirSync(join(unsafe, ".git"), { recursive: true });
  const unsafeRun = run(unsafe, ["--init-monitor", "--url", "https://exa$mple.com/", "--lang", "en"]);
  assert.equal(unsafeRun.status, 0);
  assert.match(unsafeRun.stderr, /no default URL was set/);
  assert.doesNotMatch(unsafeRun.stderr, /Without it the workflow audits/);
  assert.doesNotMatch(readFileSync(join(unsafe, ".github/workflows/search-visibility-monitor.yml"), "utf8"), /SEARCH_VISIBILITY_DEFAULT_URL: "|exa\$mple/);

  // Raw path characters are percent-encoded, and the guidance names the URL that was written.
  const encoded = join(repo, "encoded");
  mkdirSync(join(encoded, ".git"), { recursive: true });
  const encodedRun = run(encoded, ["--init-monitor", "--url", "https://example.com/O'Reilly/$(id)?q=SECRET", "--lang", "en"]);
  assert.equal(encodedRun.status, 0, encodedRun.stderr);
  assert.doesNotMatch(encodedRun.stderr, /no default URL was set/);
  assert.match(encodedRun.stderr, /Default URL: https:\/\/example\.com\/O%27Reilly\/%24\(id\)\n/);
  assert.match(encodedRun.stderr, /Without it the workflow audits https:\/\/example\.com\/O%27Reilly\/%24\(id\)\./);
  const encodedYaml = readFileSync(join(encoded, ".github/workflows/search-visibility-monitor.yml"), "utf8");
  assert.match(encodedYaml, /SEARCH_VISIBILITY_DEFAULT_URL: "https:\/\/example\.com\/O%27Reilly\/%24\(id\)"\n/);
  assert.doesNotMatch(encodedYaml, /SECRET|O'Reilly|\$\(id\)/);

  for (const args of [["--url", "ftp://example.com/"], ["--url", "example.com"], ["--lang", "ja"], ["--url", "https://a.example/", "--url", "https://b.example/"], ["extra"], ["--out", "x"]]) {
    const dir = join(repo, `bad-${args.join("-").replace(/\W+/g, "_")}`);
    mkdirSync(dir);
    const result = run(dir, ["--init-monitor", ...args]);
    assert.equal(result.status, 2, args.join(" "));
    assert.ok(!existsSync(join(dir, ".github")), args.join(" "));
  }
});

test("white-label flags warn about invalid values and store only sanitized branding", t => {
  const cwd = tempDir(t, "sv-branding-");
  const hostile = run(cwd, [demo, "--out", "hostile", "--lang", "en", "--brand-name", "  \"><script>alert(1)</script>   Acme  ",
    "--brand-logo", "javascript:alert(3)", "--accent-color", "red;}body{background:url(https://evil.example/x)}"]);
  assert.equal(hostile.status, 0, hostile.stderr);
  assert.match(hostile.stderr, /Warning: --brand-logo needs an https:\/\/ image URL/);
  assert.match(hostile.stderr, /Warning: --accent-color needs a hex color/);
  const saved = JSON.parse(readFileSync(join(cwd, "hostile/report.json"), "utf8"));
  assert.deepEqual(saved.branding, { brandName: "\"><script>alert(1)</script> Acme", brandLogo: null, accentColor: "#1b3a2d" });
  assert.doesNotMatch(JSON.stringify(saved.branding), /javascript:|evil\.example|red;/);
  const page = readFileSync(join(cwd, "hostile/index.html"), "utf8");
  assert.doesNotMatch(page, /<script>alert|evil\.example|javascript:alert/);

  const valid = run(cwd, [demo, "--out", "valid", "--lang", "en", "--brand-name", "Acme SEO", "--brand-logo", "https://acme.example/logo.png", "--accent-color", "#2563EB"]);
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(valid.stderr, "");
  assert.deepEqual(JSON.parse(readFileSync(join(cwd, "valid/report.json"), "utf8")).branding,
    { brandName: "Acme SEO", brandLogo: "https://acme.example/logo.png", accentColor: "#2563EB" });

  // Only invalid values: warn and leave the report unbranded instead of switching colors.
  const invalidOnly = run(cwd, [demo, "--out", "invalid", "--lang", "en", "--accent-color", "red", "--brand-logo", "http://insecure.example/logo.png"]);
  assert.equal(invalidOnly.status, 0, invalidOnly.stderr);
  assert.equal(invalidOnly.stderr.match(/^Warning:/gm).length, 2);
  assert.equal("branding" in JSON.parse(readFileSync(join(cwd, "invalid/report.json"), "utf8")), false);
  const koWarning = run(cwd, [demo, "--out", "invalid-ko", "--lang", "ko", "--brand-name", "   "]);
  assert.match(koWarning.stderr, /경고: --brand-name이 비어 있어 무시했습니다/);

  // render and the saved-report --output path apply the flags to an unbranded report.
  const render = run(cwd, ["render", "invalid/report.json", "--output", "rendered.html", "--brand-name", "Acme Render", "--accent-color", "#2563eb", "--lang", "en"]);
  assert.equal(render.status, 0, render.stderr);
  const rendered = readFileSync(join(cwd, "rendered.html"), "utf8");
  assert.ok(rendered.includes("Acme Render"));
  assert.ok(rendered.includes("--brand-accent:#2563eb"));
  const savedOutput = run(cwd, ["invalid/report.json", "--output", "saved.html", "--brand-name", "Acme Saved", "--lang", "en"]);
  assert.equal(savedOutput.status, 0, savedOutput.stderr);
  assert.ok(readFileSync(join(cwd, "saved.html"), "utf8").includes("Acme Saved"));
  assert.equal(run(cwd, ["render", "invalid/report.json", "--output", "bad.html", "--accent-color", "blue", "--lang", "en"]).stderr.match(/^Warning:/gm).length, 1);

  // A branded report keeps the fields that the render flags do not name.
  assert.equal(valid.status, 0);
  const keepName = run(cwd, ["render", "valid/report.json", "--output", "accent-only.html", "--accent-color", "#ff0000", "--lang", "en"]);
  assert.equal(keepName.status, 0, keepName.stderr);
  assert.equal(keepName.stderr, "");
  const accentOnly = readFileSync(join(cwd, "accent-only.html"), "utf8");
  assert.ok(accentOnly.includes("Acme SEO"));
  assert.ok(accentOnly.includes('src="https://acme.example/logo.png"'));
  assert.ok(accentOnly.includes("--brand-accent:#ff0000"));
  const keepLogo = run(cwd, ["valid/report.json", "--output", "name-only.html", "--brand-name", "Other Agency", "--lang", "en"]);
  assert.equal(keepLogo.status, 0, keepLogo.stderr);
  const nameOnly = readFileSync(join(cwd, "name-only.html"), "utf8");
  assert.ok(nameOnly.includes("Other Agency"));
  assert.ok(!nameOnly.includes("Acme SEO"));
  assert.ok(nameOnly.includes('src="https://acme.example/logo.png"'));
  assert.ok(nameOnly.includes("--brand-accent:#2563eb"));
  // Invalid flags warn and leave the existing branding untouched.
  const invalidKeep = run(cwd, ["render", "valid/report.json", "--output", "invalid-keep.html", "--accent-color", "red", "--brand-logo", "http://x.example/l.png", "--brand-name", " ", "--lang", "en"]);
  assert.equal(invalidKeep.status, 0, invalidKeep.stderr);
  assert.equal(invalidKeep.stderr.match(/^Warning:/gm).length, 3);
  const kept = readFileSync(join(cwd, "invalid-keep.html"), "utf8");
  assert.ok(kept.includes("Acme SEO") && kept.includes('src="https://acme.example/logo.png"') && kept.includes("--brand-accent:#2563eb"));
  assert.doesNotMatch(kept, /x\.example|background:red/);
  // Without flags a saved branded report renders as saved.
  assert.equal(run(cwd, ["render", "valid/report.json", "--output", "as-saved.html", "--lang", "en"]).status, 0);
  assert.ok(readFileSync(join(cwd, "as-saved.html"), "utf8").includes("Acme SEO"));
  assert.deepEqual(JSON.parse(readFileSync(join(cwd, "valid/report.json"), "utf8")).branding,
    { brandName: "Acme SEO", brandLogo: "https://acme.example/logo.png", accentColor: "#2563EB" });

  // init does not accept branding and says why instead of printing the whole usage.
  const init = run(cwd, ["init", "starter.json", "--brand-name", "Acme", "--lang", "en"]);
  assert.equal(init.status, 2);
  assert.match(init.stderr, /init does not support --brand-name\. Apply branding when you audit or render a report\./);
  assert.doesNotMatch(init.stderr, /^Usage:/m);
  assert.ok(!existsSync(join(cwd, "starter.json")));
  const initKo = run(cwd, ["init", "starter.json", "--brand-logo", "https://acme.example/l.png", "--accent-color", "#000", "--lang", "ko"]);
  assert.equal(initKo.status, 2);
  assert.match(initKo.stderr, /init은 --brand-logo, --accent-color을 지원하지 않습니다/);
  assert.ok(!existsSync(join(cwd, "starter.json")));
  // A logo whose host is not a plain domain or IPv4 address is refused with the reason (COR2-4).
  for (const [lang, pattern] of [["en", /Warning: --brand-logo needs an https:\/\/ image URL without credentials whose host is a domain name or an IPv4 address \(no IPv6 or special characters\)/],
    ["ko", /경고: --brand-logo에는 .*호스트는 도메인 이름이나 IPv4 주소여야 합니다\(IPv6·특수 문자 불가\)/]]) {
    const ipv6 = run(cwd, ["render", "valid/report.json", "--output", `ipv6-${lang}.html`, "--brand-logo", "https://[::1]/logo.png", "--lang", lang]);
    assert.equal(ipv6.status, 0, ipv6.stderr);
    assert.match(ipv6.stderr, pattern);
    assert.ok(readFileSync(join(cwd, `ipv6-${lang}.html`), "utf8").includes('src="https://acme.example/logo.png"'));
  }
});

test("compare refuses white-label flags and names a history of three or more reports", t => {
  const cwd = tempDir(t, "sv-compare-");
  assert.equal(run(cwd, [demo, "--out", "a", "--lang", "en"]).status, 0);
  const report = JSON.parse(readFileSync(join(cwd, "a/report.json"), "utf8"));
  for (const [index, date] of ["2026-12-01", "2026-12-08"].entries()) {
    writeFileSync(join(cwd, `r${index}.json`), JSON.stringify({ ...report, generatedAt: `${date}T00:00:00.000Z` }));
  }
  for (const args of [["compare", "a/report.json", "r0.json", "--out", "c1", "--brand-name", "Acme"],
    ["compare", "a/report.json", "r0.json", "r1.json", "--output", "h.html", "--accent-color", "#2563eb"],
    ["--compare", "a/report.json", "r0.json", "--output", "c.html", "--brand-logo", "https://acme.example/logo.png"]]) {
    const result = run(cwd, [...args, "--lang", "en"]);
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, /^compare does not support --(?:brand-name|accent-color|brand-logo)\. Apply branding when you audit or render each report\./);
  }
  assert.ok(!existsSync(join(cwd, "c1")) && !existsSync(join(cwd, "h.html")) && !existsSync(join(cwd, "c.html")));
  assert.match(run(cwd, ["compare", "a/report.json", "r0.json", "--lang", "ko", "--brand-name", "Acme"]).stderr, /compare는 --brand-name을 지원하지 않습니다/);

  const pair = run(cwd, ["compare", "r0.json", "a/report.json", "--out", "pair", "--lang", "en"]);
  assert.equal(pair.status, 0, pair.stderr);
  assert.match(pair.stdout, /^Created before-and-after comparison\./);
  const history = run(cwd, ["compare", "r0.json", "r1.json", "a/report.json", "--out", "history", "--lang", "en"]);
  assert.equal(history.status, 0, history.stderr);
  assert.match(history.stdout, /^Created report history \(trend\) from 3 reports\./);
  assert.match(run(cwd, ["compare", "r0.json", "r1.json", "a/report.json", "--out", "history-ko", "--lang", "ko"]).stdout, /^보고서 3개로 추이\(이력\) 보고서를 생성했습니다\./);
});

test("the MCP server starts from a skill folder installed without package.json (REL-4)", t => {
  const dir = tempDir(t, "sv-skill-only-");
  const skill = join(dir, "a", "b", "seo-orchestrator");
  cpSync(join(root, "skills/seo-orchestrator"), skill, { recursive: true });
  assert.ok(!existsSync(join(dir, "a", "package.json")));
  const input = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
  ].map(message => JSON.stringify(message)).join("\n") + "\n";
  const result = spawnSync(process.execPath, [join(skill, "scripts/visibility.mjs"), "mcp", "--lang", "en"], { cwd: dir, input, encoding: "utf8", timeout: 30000, env: cleanEnv({}) });
  assert.equal(result.status, 0, result.stderr);
  const [init, list] = result.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(init.result.serverInfo, { name: "search-visibility", version: pkg.version });
  assert.ok(list.result.tools.length > 0);
  assert.doesNotMatch(readFileSync(join(root, "skills/seo-orchestrator/scripts/mcp.mjs"), "utf8"), /\.\.\/\.\.\/\.\.\/package\.json/);
});

test("the MCP Registry entry starts the server with English output", t => {
  const server = JSON.parse(readFileSync(join(root, "server.json"), "utf8"));
  assert.deepEqual(server.packages[0].packageArguments, [{ type: "positional", value: "mcp" }, { type: "named", name: "--lang", value: "en" }]);
  const cwd = tempDir(t, "sv-mcp-");
  const messages = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "v1101", version: "1" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "compare_report_history", arguments: { reports: [] } } },
  ].map(message => JSON.stringify(message)).join("\n") + "\n";
  // Registry clients pass a named argument either as "--lang en" or "--lang=en".
  for (const args of [["mcp", "--lang", "en"], ["mcp", "--lang=en"]]) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, input: messages, encoding: "utf8", timeout: 15000, env: cleanEnv({ LANG: "ko_KR.UTF-8" }) });
    assert.equal(result.status, 0, result.stderr);
    const reply = JSON.parse(result.stdout.trim().split("\n").at(-1));
    assert.equal(reply.result.content[0].text, "Provide 2 to 10 reports.");
  }
});
