import { NextRequest, NextResponse } from "next/server";
import { ageToBrfssGroup, assessRisk, notApplicable } from "@/lib/risk-model/predict";

// Plausible human ranges. Anything outside is rejected rather than silently clipped.
const RANGES: Record<string, [number, number]> = {
  age: [18, 110],
  sysBP: [70, 260],
  diaBP: [40, 150],
  totChol: [80, 500],
  glucose: [30, 600],
  BMI: [12, 70],
  heartRate: [30, 220],
};
const BINARY = ["male", "currentSmoker", "BPMeds", "diabetes", "highBP", "highChol", "heartDisease", "diffWalk"];

/**
 * POST /api/risk-assess
 * Body: { age, male, sysBP, diaBP?, totChol?, glucose?, BMI?, heartRate?, currentSmoker?, BPMeds?, diabetes?,
 *         highBP?, highChol?, heartDisease?, diffWalk?, generalHealth? }   (male etc. are 0 or 1)
 * Returns the heart-disease and diabetes estimates, each with the factors behind it.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "A JSON object of inputs is required." }, { status: 400 });
    }

    const num = (k: string) => (body[k] === undefined || body[k] === null || body[k] === "" ? undefined : Number(body[k]));
    const input: Record<string, number | undefined> = {};
    for (const [k, [lo, hi]] of Object.entries(RANGES)) {
      const v = num(k);
      if (v === undefined) continue;
      if (!Number.isFinite(v) || v < lo || v > hi) {
        return NextResponse.json({ error: `${k} must be a number between ${lo} and ${hi}.` }, { status: 400 });
      }
      input[k] = v;
    }
    for (const k of BINARY) {
      const v = num(k);
      if (v === undefined) continue;
      if (v !== 0 && v !== 1) return NextResponse.json({ error: `${k} must be 0 or 1.` }, { status: 400 });
      input[k] = v;
    }
    const gh = num("generalHealth");
    if (gh !== undefined && (!Number.isInteger(gh) || gh < 1 || gh > 5)) {
      return NextResponse.json(
        { error: "generalHealth must be a whole number from 1 (excellent) to 5 (poor)." },
        { status: 400 },
      );
    }

    // Both models predict who will DEVELOP the condition, so a person who already has it gets no estimate.
    const heart =
      input.heartDisease === 1
        ? notApplicable("heart", "You reported existing heart disease. This estimate is for people who have not had it yet.")
        : assessRisk("heart", input);
    const diabetes = input.diabetes === 1
      ? notApplicable("diabetes", "You reported an existing diabetes diagnosis. This estimate is for developing diabetes, so it does not apply.")
      : assessRisk("diabetes", {
      Age: input.age === undefined ? undefined : ageToBrfssGroup(input.age),
      Sex: input.male,
      BMI: input.BMI,
      // The survey question is "told you have high blood pressure". One reading counts only well into the diagnostic
      // range (140/90), and taking blood-pressure medication counts too. A normal reading on medication is still "high".
      HighBP:
        input.highBP ??
        (input.BPMeds === 1 || (input.sysBP ?? 0) >= 140 || (input.diaBP ?? 0) >= 90
          ? 1
          : input.sysBP === undefined
            ? undefined
            : 0),
      HighChol: input.highChol ?? (input.totChol === undefined ? undefined : input.totChol >= 240 ? 1 : 0),
      GenHlth: gh,
      HeartDiseaseorAttack: input.heartDisease,
      DiffWalk: input.diffWalk,
    });

    // The survey behind the diabetes model has no glucose question, so glucose is checked against standard cut-offs.
    const glucoseNote =
      input.glucose === undefined
        ? null
        : input.glucose >= 200
          ? "Your recorded blood glucose is in the range used to diagnose diabetes. Please see a doctor for a proper test."
          : input.glucose >= 126
            ? "Your recorded blood glucose is high if it was taken while fasting. Consider discussing it with a doctor."
            : null;

    return NextResponse.json({ heart, diabetes, glucoseNote });
  } catch (error) {
    console.error("risk-assess error:", error);
    return NextResponse.json({ error: "Risk assessment failed" }, { status: 500 });
  }
}
