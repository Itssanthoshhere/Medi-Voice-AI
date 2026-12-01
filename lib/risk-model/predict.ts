/**
 * Health-risk inference. Two logistic-regression models trained offline by ml/train_risk_models.py are exported
 * as plain weights in models.json, so no ML library is needed at runtime.
 *
 *   heart     10-year coronary heart disease risk (Framingham Heart Study)
 *   diabetes  diabetes risk (CDC BRFSS 2015 survey)
 *
 * Missing inputs are replaced by the training median and reported back as `assumed`.
 */
import raw from "./models.json";

export type ModelId = "heart" | "diabetes";
export type RiskInputs = Partial<Record<string, number | null>>;

interface Feature {
  id: string;
  label: string;
  unit: string;
  kind: "continuous" | "binary" | "ordinal";
  median: number;
  lo: number;
  hi: number;
  mean: number;
  std: number;
  coef: number;
}
interface RiskSpec {
  baseRate: number;
  intercept: number;
  features: Feature[];
}

const specs = raw as unknown as Record<ModelId, RiskSpec>;

/** Inputs without which a result would be meaningless. Everything else can be assumed. */
const REQUIRED: Record<ModelId, string[]> = { heart: ["age", "male", "sysBP"], diabetes: ["Age", "Sex", "BMI"] };

/** Risk bands on the model's own probability. Dataset-relative, not clinical thresholds. */
const BANDS: Record<ModelId, [number, number]> = { heart: [0.1, 0.2], diabetes: [0.1, 0.25] };

export interface Factor {
  id: string;
  label: string;
  value: number;
  unit: string;
  /** Change in log-odds versus an average person in the study. Positive raises the estimate. */
  effect: number;
}

export interface RiskResult {
  model: ModelId;
  ready: boolean;
  missingRequired: string[];
  risk?: number;
  band?: "lower" | "moderate" | "higher";
  baseRate: number;
  /** risk divided by the study's average risk */
  relativeToAverage?: number;
  assumed: string[];
  raising: Factor[];
  lowering: Factor[];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function assessRisk(model: ModelId, inputs: RiskInputs): RiskResult {
  const spec = specs[model];
  const given = (id: string) => {
    const v = inputs[id];
    return typeof v === "number" && Number.isFinite(v) ? v : undefined;
  };

  const missingRequired = REQUIRED[model].filter((id) => given(id) === undefined);
  if (missingRequired.length) {
    return { model, ready: false, missingRequired, baseRate: spec.baseRate, assumed: [], raising: [], lowering: [] };
  }

  let z = spec.intercept;
  const assumed: string[] = [];
  const factors: Factor[] = [];
  for (const f of spec.features) {
    const v = given(f.id);
    if (v === undefined) assumed.push(f.id);
    const x = Math.min(f.hi, Math.max(f.lo, v ?? f.median));
    const effect = f.coef * ((x - f.mean) / f.std);
    z += effect;
    if (v !== undefined) factors.push({ id: f.id, label: f.label, value: v, unit: f.unit, effect });
  }

  const risk = sigmoid(z);
  const [mid, high] = BANDS[model];
  const byEffect = [...factors].sort((a, b) => b.effect - a.effect);
  return {
    model,
    ready: true,
    missingRequired: [],
    risk,
    band: risk >= high ? "higher" : risk >= mid ? "moderate" : "lower",
    baseRate: spec.baseRate,
    relativeToAverage: risk / spec.baseRate,
    assumed,
    raising: byEffect.filter((f) => f.effect > 0.05).slice(0, 3),
    lowering: byEffect.filter((f) => f.effect < -0.05).reverse().slice(0, 2),
  };
}

/** BRFSS age groups: 1 = 18-24, 2 = 25-29, ... 12 = 75-79, 13 = 80 or older. */
export function ageToBrfssGroup(age: number): number {
  return Math.min(13, Math.max(1, age < 25 ? 1 : Math.floor((age - 25) / 5) + 2));
}
