// 복사해 셸에 붙여 넣는 확인 명령. 웹은 이 함수의 소스를 페이지에 그대로 넣으므로 바깥 값을 참조하지 않는다.
// URL은 sh·zsh·PowerShell·cmd에서 한 인수가 되도록 큰따옴표로 감싸고, 큰따옴표 안에서도 해석되는 문자는 퍼센트 인코딩한다.
export function verifyCommand(url, lang, excluded, failOn = [], minScore, severity) {
  const quoted = '"' + String(url).replace(/[$`\\"!\s]/g, (char) => encodeURIComponent(char).replace("!", "%21")) + '"';
  const rules = failOn.length && failOn.every((rule) => typeof rule === "string" && /^[a-z][a-z-]*$/.test(rule))
    ? " --fail-on " + failOn.join(",") : "";
  const minimum = Number.isInteger(minScore) && minScore >= 0 && minScore <= 100 ? " --min-score " + minScore : "";
  const severityFlag = ["error", "warning"].includes(severity) ? " --severity " + severity : "";
  const flags = rules || minimum || severityFlag
    ? " --ci" + rules + minimum + severityFlag
    : " --crawl --max-pages 40 --fail-on-findings";
  return "npx search-visibility " + quoted + flags + (excluded ? " --expect-excluded" : "") + " --lang " + (lang === "ko" ? "ko" : "en");
}
