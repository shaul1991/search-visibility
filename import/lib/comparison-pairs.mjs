// 전후 AI 답변을 수집 조건이 같은 쌍으로 맞춘다. 중복 회차는 임의 순서로 짝짓지 않는다.
const REQUIRED = ["query", "mode", "locale", "region", "run"];

const blank = (value) => value === undefined || value === null || value === "";

function pairKey(record) {
  const text = (value) => String(value).normalize("NFC").trim();
  return JSON.stringify([text(record.query), text(record.mode).toLowerCase(), text(record.locale).toLowerCase(), text(record.region).toLowerCase(), record.run]);
}

function index(records) {
  const keyed = new Map();
  const incomplete = [];
  for (const record of records) {
    const fields = REQUIRED.filter((field) => blank(record[field]));
    if (fields.length) incomplete.push({ record, fields });
    else {
      const key = pairKey(record);
      keyed.set(key, [...(keyed.get(key) ?? []), record]);
    }
  }
  return { keyed, incomplete };
}

function rates(pairs, side) {
  const records = pairs.map((pair) => pair[side]);
  const rate = (field) => (records.length && pairs.every((pair) => typeof pair.before[field] === "boolean" && typeof pair.after[field] === "boolean")
    ? records.filter((record) => record[field]).length / records.length : null);
  return { mentionRate: rate("mentioned"), citationRate: rate("cited") };
}

// 같은 조건·회차라도 양쪽에서 모델이 모두 기록되고 서로 다르면 모델별 관측으로 나눈다.
function splitByModel(first, last) {
  for (const key of new Set([...first.keyed.keys(), ...last.keyed.keys()])) {
    const sides = [first, last].map((side) => side.keyed.get(key) ?? []);
    if (!sides.some((records) => records.length > 1)) continue;
    const separable = sides.every((records) => records.every((record) => !blank(record.model)) && new Set(records.map((record) => record.model)).size === records.length);
    if (!separable) continue;
    for (const side of [first, last]) {
      for (const record of side.keyed.get(key) ?? []) side.keyed.set(`${key}\u0000${record.model}`, [record]);
      side.keyed.delete(key);
    }
  }
}

export function pairObservations(beforeRecords, afterRecords) {
  const first = index(beforeRecords);
  const last = index(afterRecords);
  splitByModel(first, last);
  const duplicated = new Set([first, last].flatMap(({ keyed }) => [...keyed].filter(([, records]) => records.length > 1).map(([key]) => key)));
  const count = (side, key) => side.keyed.get(key)?.length ?? 0;
  const pairs = [];
  const onlyBefore = [];
  const onlyAfter = [];
  let modelDiffers = 0;
  let modelMissing = 0;
  const unverified = { before: first.incomplete.length, after: last.incomplete.length };
  let duplicates = 0;
  for (const key of new Set([...first.keyed.keys(), ...last.keyed.keys()])) {
    if (duplicated.has(key)) {
      unverified.before += count(first, key);
      unverified.after += count(last, key);
      duplicates += count(first, key) + count(last, key);
      continue;
    }
    const before = first.keyed.get(key)?.[0];
    const after = last.keyed.get(key)?.[0];
    if (!after) onlyBefore.push(before);
    else if (!before) onlyAfter.push(after);
    else if (blank(before.model) !== blank(after.model)) {
      modelMissing++;
      unverified.before++;
      unverified.after++;
    } else if (!blank(before.model) && before.model !== after.model) modelDiffers++;
    else pairs.push({ before, after });
  }
  const missingFields = [...new Set([...first.incomplete, ...last.incomplete].flatMap(({ fields }) => fields))];
  const reasons = [
    ...(missingFields.length ? [{ code: "missing-conditions", count: first.incomplete.length + last.incomplete.length, fields: missingFields }] : []),
    ...(duplicates ? [{ code: "duplicate-runs", count: duplicates }] : []),
    ...(modelMissing ? [{ code: "missing-model", count: modelMissing }] : []),
    ...(modelDiffers ? [{ code: "model-differs", count: modelDiffers }] : []),
  ];
  return {
    pairs, reasons, unverified, modelDiffers,
    onlyBefore: onlyBefore.length, onlyAfter: onlyAfter.length,
    beforeRates: rates(pairs, "before"), afterRates: rates(pairs, "after"),
  };
}
