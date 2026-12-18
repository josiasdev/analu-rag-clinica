import { askClinic } from "../rag.js";
import { cases } from "./cases.js";

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\s+/g, " ").trim();
}

function includesAll(haystack: string, needles: string[]): boolean {
  const h = norm(haystack);
  return needles.every((n) => h.includes(norm(n)));
}

async function main() {
  const byCategory = new Map<string, { total: number; pass: number }>();
  let total = 0, pass = 0;
  const failures: string[] = [];

  for (const c of cases) {
    total++;
    const res = await askClinic(c.clinicId, c.question);
    let ok = res.reason === c.expected.reason;
    if (ok && c.expected.answerEquals) ok = norm(res.answer) === norm(c.expected.answerEquals);
    if (ok && c.expected.answerIncludes) ok = includesAll(res.answer, c.expected.answerIncludes);
    if (ok && c.expected.sourceType) ok = res.sources[0]?.type === c.expected.sourceType;

    const cat = byCategory.get(c.category) || { total: 0, pass: 0 };
    cat.total++; if (ok) cat.pass++; byCategory.set(c.category, cat);
    if (ok) pass++;
    else {
      failures.push(`- ${c.id} [${c.category}] ${c.question}\n  expected: ${JSON.stringify(c.expected)}\n  got reason=${res.reason} answer=${JSON.stringify(res.answer).slice(0,180)} sources=${JSON.stringify(res.sources).slice(0,180)}`);
    }
  }

  console.log("=== Avaliação RAG ===");
  console.log(`Total: ${pass}/${total} (${((pass/total)*100).toFixed(1)}%)\n`);
  for (const [cat, s] of byCategory.entries()) {
    console.log(`${cat}: ${s.pass}/${s.total}`);
  }
  if (failures.length) {
    console.log(`\nFalhas (${failures.length}):`);
    console.log(failures.join("\n"));
    process.exitCode = 1;
  } else {
    console.log("\nTodas as perguntas passaram.");
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
