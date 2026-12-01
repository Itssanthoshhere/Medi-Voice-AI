/**
 * Symptom -> disease inference. The model (logistic regression, trained offline by
 * ml/train_symptom_model.py) is exported as model.json, so no ML library or Python is needed at runtime.
 *
 * score[d] = base[d] + sum(delta[d][s] for each reported symptom s), then a temperature-scaled softmax.
 * The model was trained on randomly thinned cases, so partial symptom lists (2-5 symptoms) are in-distribution.
 */
import raw from "./model.json";

interface SymptomModel {
  temperature: number;
  symptoms: string[];
  diseases: string[];
  base: number[]; // [disease]
  delta: number[][]; // [disease][symptom]
}

const model = raw as unknown as SymptomModel;
const index = new Map(model.symptoms.map((s, i) => [s, i]));

export const SYMPTOM_VOCABULARY: string[] = model.symptoms;
export const MAX_SYMPTOMS = 12; // the training data has 1-12 symptoms per case

export interface DiseasePrediction {
  disease: string;
  probability: number;
}

/** Rank diseases for the given symptoms. Unknown symptoms are ignored. Returns [] if none are known. */
export function predictDiseases(symptoms: string[], topK = 5): DiseasePrediction[] {
  const active = Array.from(new Set(symptoms))
    .map((s) => index.get(s))
    .filter((i): i is number => i !== undefined);
  if (active.length === 0) return [];

  const logits = model.base.map((b, d) => {
    let sum = b;
    for (const j of active) sum += model.delta[d][j];
    return sum / model.temperature;
  });

  const max = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - max));
  const total = exps.reduce((a, b) => a + b, 0);

  return model.diseases
    .map((disease, i) => ({ disease, probability: exps[i] / total }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, topK);
}
