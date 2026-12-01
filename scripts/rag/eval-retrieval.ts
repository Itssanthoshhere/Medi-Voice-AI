// Retrieval evaluation. Run with:  npx tsx scripts/rag/eval-retrieval.ts
// Each question is a plain-language patient query; `want` lists the MedlinePlus topics that would be a correct source.
import { createRetriever, DEFAULT_PARAMS, RetrieverParams } from "../../lib/rag/retrieve";

// The untuned starting point (no filter, no lexicon). DEFAULT_PARAMS is the tuned setting that ships.
const FIRST_VERSION: RetrieverParams = { k1: 1.5, b: 0.75, titleRepeat: 3, titleBonus: 0, minCoverage: 0, lexicon: false };

const IN_SCOPE: { q: string; want: string[] }[] = [
  { q: "what is high blood pressure and how is it treated", want: ["High Blood Pressure"] },
  { q: "why do I get headaches with nausea and sensitivity to light", want: ["Migraine", "Headaches"] },
  { q: "I keep getting a burning feeling in my chest after eating", want: ["Heartburn", "GERD"] },
  { q: "how do I know if my child has an ear infection", want: ["Ear Infections"] },
  { q: "what causes kidney stones and sharp pain in my side", want: ["Kidney Stones"] },
  { q: "it burns when I pee and I need to go all the time", want: ["Urinary Tract Infections"] },
  { q: "my joints are stiff and painful in the morning", want: ["Arthritis", "Rheumatoid Arthritis"] },
  { q: "what triggers wheezing and shortness of breath attacks", want: ["Asthma"] },
  { q: "how can I lower my cholesterol", want: ["Cholesterol"] },
  { q: "what are the warning signs of a stroke", want: ["Stroke"] },
  { q: "I feel tired all the time and look pale", want: ["Anemia"] },
  { q: "symptoms of an underactive thyroid", want: ["Hypothyroidism", "Thyroid Diseases"] },
  { q: "I cannot fall asleep at night", want: ["Insomnia", "Sleep Disorders"] },
  { q: "how do I tell the difference between a cold and the flu", want: ["Common Cold", "Flu"] },
  { q: "my throat is sore and my glands are swollen", want: ["Sore Throat", "Streptococcal Infections", "Tonsillitis"] },
  { q: "I have had diarrhea and vomiting for two days", want: ["Diarrhea", "Gastroenteritis", "Vomiting"] },
  { q: "what is type 2 diabetes", want: ["Diabetes Type 2"] },
  { q: "dry itchy patches of skin that keep coming back", want: ["Eczema"] },
  { q: "how do I get rid of acne on my face", want: ["Acne"] },
  { q: "what are the signs of depression", want: ["Depression"] },
  { q: "sudden panic attacks with a racing heart", want: ["Panic Disorder", "Anxiety"] },
  { q: "lower back pain that will not go away", want: ["Back Pain"] },
  { q: "how do I treat a sprained ankle", want: ["Sprains and Strains"] },
  { q: "what is osteoporosis and who gets it", want: ["Osteoporosis"] },
  { q: "crushing chest pain spreading to my left arm", want: ["Heart Attack"] },
  { q: "sneezing and itchy eyes every spring from pollen", want: ["Hay Fever", "Allergic Rhinitis"] },
  { q: "my gums bleed when I brush my teeth", want: ["Gum Disease"] },
  { q: "irregular periods and excess hair growth", want: ["Polycystic Ovary Syndrome", "Menstruation"] },
  { q: "I am constipated and my stools are hard", want: ["Constipation"] },
  { q: "I feel dizzy and the room spins", want: ["Dizziness and Vertigo"] },
  { q: "my eye is red itchy and has discharge", want: ["Pink Eye"] },
  { q: "what is dengue fever and how is it spread", want: ["Dengue"] },
  { q: "chills and fever after travelling to a tropical area malaria", want: ["Malaria"] },
  { q: "a cough that has lasted for weeks with night sweats", want: ["Tuberculosis"] },
  { q: "what are gallstones and what are the symptoms", want: ["Gallstones"] },
  { q: "do I need more vitamin D", want: ["Vitamin D"] },
  { q: "why am I losing my hair", want: ["Hair Loss"] },
  { q: "how to lose weight safely if I am obese", want: ["Obesity", "Weight Control"] },
  { q: "what are the symptoms of coronavirus", want: ["COVID-19 (Coronavirus Disease 2019)"] },
  { q: "my toddler has a fever what should I do", want: ["Fever"] },
  { q: "pain in the lower right abdomen that is getting worse", want: ["Appendicitis"] },
  { q: "cough with fever and trouble breathing lung infection", want: ["Pneumonia", "Acute Bronchitis"] },
  { q: "I get itchy raised welts on my skin", want: ["Hives"] },
  { q: "sudden painful swollen big toe", want: ["Gout"] },
  { q: "what are the signs of a seizure disorder", want: ["Epilepsy", "Seizures"] },
  { q: "blocked nose and pressure around my eyes and cheeks", want: ["Sinusitis"] },
  { q: "hot flashes and mood changes in my fifties", want: ["Menopause"] },
  { q: "painful blisters in a stripe on one side of my body", want: ["Shingles"] },
  { q: "what is lyme disease after a tick bite", want: ["Lyme Disease"] },
];

// Questions the corpus should NOT answer: retrieval should return nothing.
const OUT_OF_SCOPE = [
  "how do I fix the engine in my car",
  "best recipe for chocolate cake",
  "who won the cricket match yesterday",
  "how to write a cover letter",
  "what is the capital of france",
  "tell me a joke",
  "which laptop should I buy for gaming",
  "how do I learn to play the guitar",
  "what time does the train to the airport leave",
  "explain how a blockchain works",
  "can you recommend a good movie for tonight",
  "how do I change a tyre",
];

// Tune on the even-numbered questions (dev), report on the odd-numbered ones (test).
const split = <T,>(xs: T[], rem: number) => xs.filter((_, i) => i % 2 === rem);
const DEV = { inScope: split(IN_SCOPE, 0), oos: split(OUT_OF_SCOPE, 0) };
const TEST = { inScope: split(IN_SCOPE, 1), oos: split(OUT_OF_SCOPE, 1) };

function evaluate(params: RetrieverParams, set: typeof DEV) {
  const retrieve = createRetriever(params);
  let hit1 = 0, hit3 = 0, rr = 0;
  const misses: string[] = [];
  for (const { q, want } of set.inScope) {
    const titles = retrieve(q, 5, { perTopic: 1 }).map((s) => s.title);
    const rank = titles.findIndex((t) => want.includes(t));
    if (rank === 0) hit1++;
    if (rank >= 0 && rank < 3) hit3++;
    if (rank >= 0) rr += 1 / (rank + 1);
    if (rank < 0 || rank > 2)
      misses.push(`  - "${q}"\n      want ${want.join(" | ")}\n      got  ${titles.slice(0, 3).join(" | ") || "(nothing)"}`);
  }
  const n = set.inScope.length;
  const falsePos = set.oos.filter((q) => retrieve(q).length > 0).length;
  return { hit1: hit1 / n, hit3: hit3 / n, mrr: rr / n, falsePos: falsePos / set.oos.length, misses, n, nOos: set.oos.length };
}

const fmt = (r: ReturnType<typeof evaluate>) =>
  `hit@1 ${(r.hit1 * 100).toFixed(1)}%  hit@3 ${(r.hit3 * 100).toFixed(1)}%  MRR ${r.mrr.toFixed(3)}  wrongly-answered off-topic ${(r.falsePos * 100).toFixed(0)}% (${r.nOos} qs)`;

// Grid search on DEV: maximise hit@3 + MRR, with off-topic answers heavily penalised.
let best: { params: RetrieverParams; score: number } | null = null;
for (const titleRepeat of [1, 2, 3])
  for (const k1 of [1.2, 1.5, 2.0])
    for (const b of [0.5, 0.75, 0.9])
      for (const minCoverage of [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4])
        for (const titleBonus of [0, 0.25, 0.5, 1, 2])
        for (const lexicon of [false, true]) {
          const params = { k1, b, titleRepeat, titleBonus, minCoverage, lexicon };
          const r = evaluate(params, DEV);
          const score = r.hit3 + r.mrr - 1.5 * r.falsePos;
          if (!best || score > best.score) best = { params, score };
        }
const tuned = best!.params;

console.log(`DEV  (${DEV.inScope.length} in-scope) baseline : ${fmt(evaluate(FIRST_VERSION, DEV))}`);
console.log(`DEV  tuned ${JSON.stringify(tuned)}\n                              : ${fmt(evaluate(tuned, DEV))}\n`);
const tunedTest = evaluate(tuned, TEST);
console.log(`TEST (${TEST.inScope.length} in-scope) baseline : ${fmt(evaluate(FIRST_VERSION, TEST))}`);
console.log(`TEST tuned                    : ${fmt(tunedTest)}`);
console.log(`\nALL ${IN_SCOPE.length} in-scope, tuned: ${fmt(evaluate(tuned, { inScope: IN_SCOPE, oos: OUT_OF_SCOPE }))}`);
if (tunedTest.misses.length) console.log(`\nTEST misses (not in top 3):\n` + tunedTest.misses.join("\n"));
