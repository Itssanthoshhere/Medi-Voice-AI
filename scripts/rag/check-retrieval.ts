// Fast regression checks for retrieval.  Run with:  npx tsx scripts/rag/check-retrieval.ts
import { retrieve, tokenize } from "../../lib/rag/retrieve";
import { splitSources } from "../../lib/rag/citations";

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

check("a specific title beats a generic one", titles("lower back pain for two weeks")[0] !== "Pain" && titles("lower back pain for two weeks").includes("Back Pain"));
check("who it is about does not drown the condition", titles("my toddler has a fever").includes("Fever"));

// The "Sources used" line is read, removed from the text, and inline [n] still counts.
const a = splitSources("Take rest and fluids [1].\n\nSources used: [1][3]", 3);
check("sources line removed", a.text === "Take rest and fluids [1].");
check("sources line read", JSON.stringify(a.cited) === "[1,3]");
check("none means none", splitSources("General advice.\nSources used: none", 3).cited.length === 0);
check("inline citation without the line", JSON.stringify(splitSources("This is GERD [2].", 3).cited) === "[2]");
check("numbers beyond the references are ignored", splitSources("x\nSources used: [7]", 3).cited.length === 0);
check("no sources line leaves the text alone", splitSources("Plain answer.", 3).text === "Plain answer.");
// The doctor prompt asks for a disclaimer, which can come after the sources line.
const d = splitSources("Rest well.\nSources used: [1]\n\nAny medication change must be confirmed with a doctor.", 3);
check("sources line removed even when a disclaimer follows", !/sources used/i.test(d.text) && d.text.endsWith("with a doctor.") && JSON.stringify(d.cited) === "[1]");
check("a sentence containing the words is not cut", splitSources("Please check the sources used in the study for details.", 3).text === "Please check the sources used in the study for details.");
const inline = splitSources("Please see a doctor if it lasts. Sources used: [1][2]", 3);
check("marker at the end of a sentence is removed", inline.text === "Please see a doctor if it lasts." && JSON.stringify(inline.cited) === "[1,2]");
check("bold marker mid-line is removed", !/sources/i.test(splitSources("Rest well. **Sources used:** [1] Any change needs a doctor.", 3).text));
check("a plain Sources: line is also removed", !/sources/i.test(splitSources("Rest well.\n\nSources: [1]", 3).text));

console.log(bad === 0 ? "OK: retrieval checks pass" : `FAIL: ${bad} checks`);
process.exit(bad === 0 ? 0 : 1);
