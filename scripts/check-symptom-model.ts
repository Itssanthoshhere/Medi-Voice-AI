// Verifies the TypeScript model matches the Python one.  Run with:  npx tsx scripts/check-symptom-model.ts
import golden from "../ml/results/golden_cases.json";
import { predictDiseases } from "../lib/symptom-model/predict";

let bad = 0;
for (const [i, g] of (golden as { symptoms: string[]; top3: [string, number][] }[]).entries()) {
  const got = predictDiseases(g.symptoms, 3);
  const ok = got.every((p, k) => p.disease === g.top3[k][0] && Math.abs(p.probability - g.top3[k][1]) < 1e-3);
  if (!ok) {
    bad++;
    console.log(`case ${i} differs`, g.top3, got.map((p) => [p.disease, +p.probability.toFixed(4)]));
  }
}
console.log(bad === 0 ? `OK: ${golden.length} golden cases match` : `FAIL: ${bad} mismatches`);
process.exit(bad === 0 ? 0 : 1);
