// Published package version. `--version` reads it here so it works from npm, npx and an
// individually installed skill (which has no package.json). Keep it equal to package.json
// "version" on every release; tests/v1101-monitor-cli.test.mjs fails until they match.
export const VERSION = "1.10.0";
