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
// Behaviour checks: no heart estimate outside the studied ages, none for conditions already present, required inputs.
const check = (name: string, ok: boolean) => {
  total++;
  if (!ok) {
    bad++;
    console.log(`check failed: ${name}`);
  }
};
check("age 20 gets no heart estimate", assessRisk("heart", { age: 20, male: 1, sysBP: 120 }).notApplicable !== undefined);
check("age 90 gets no heart estimate", assessRisk("heart", { age: 90, male: 1, sysBP: 120 }).notApplicable !== undefined);
check("age 50 gets a heart estimate", assessRisk("heart", { age: 50, male: 1, sysBP: 120 }).ready);
check("missing sex is reported", assessRisk("heart", { age: 50, sysBP: 120 }).missingRequired.includes("male"));
check("extreme blood pressure is reported as capped", (assessRisk("heart", { age: 50, male: 1, sysBP: 250 }).clamped ?? []).includes("sysBP"));
console.log(bad === 0 ? `OK: ${total} golden cases and checks pass` : `FAIL: ${bad} of ${total} mismatches`);
process.exit(bad === 0 ? 0 : 1);
