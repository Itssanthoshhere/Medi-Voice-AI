// Fast regression checks for retrieval.  Run with:  npx tsx scripts/rag/check-retrieval.ts
import { retrieve, tokenize } from "../../lib/rag/retrieve";

let bad = 0;
const check = (name: string, ok: boolean) => {
  if (!ok) {
    bad++;
    console.log(`check failed: ${name}`);
  }
};

// Word forms of the same word must meet in the index ("depressed" used to miss the Depression page).
check("depressed ~ depression", tokenize("depressed")[0] === tokenize("depression")[0]);
check("infected ~ infection", tokenize("infected")[0] === tokenize("infection")[0]);

const titles = (q: string) => retrieve(q, 3, { perTopic: 1 }).map((s) => s.title);
check("depression question finds Depression", titles("I feel depressed and hopeless and cannot get out of bed").includes("Depression"));
check("heartburn question finds GERD or Heartburn", titles("burning feeling in my chest after eating").some((t) => ["GERD", "Heartburn"].includes(t)));
check("off-topic question finds nothing", retrieve("how do I fix the engine in my car").length === 0);

console.log(bad === 0 ? "OK: retrieval checks pass" : `FAIL: ${bad} checks`);
process.exit(bad === 0 ? 0 : 1);
