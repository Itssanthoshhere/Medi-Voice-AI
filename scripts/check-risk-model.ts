// Verifies the TypeScript risk model matches the Python one.  Run with:  npx tsx scripts/check-risk-model.ts
import golden from "../ml/results/risk_golden_cases.json";
import { assessRisk, ModelId } from "../lib/risk-model/predict";

let bad = 0;
let total = 0;
for (const model of ["heart", "diabetes"] as ModelId[]) {
  for (const [i, g] of (golden[model] as { inputs: Record<string, number | null>; risk: number }[]).entries()) {
    total++;
    const got = assessRisk(model, g.inputs).risk;
    if (got === undefined || Math.abs(got - g.risk) > 1e-4) {
      bad++;
      console.log(`${model} case ${i}: expected ${g.risk}, got ${got}`);
    }
  }
}
console.log(bad === 0 ? `OK: ${total} golden cases match` : `FAIL: ${bad} of ${total} mismatches`);
process.exit(bad === 0 ? 0 : 1);
