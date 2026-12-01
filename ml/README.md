# Symptom → condition model (`ml/`)

A machine-learning model that ranks the conditions a set of reported symptoms most resembles. It powers the
**ML Symptom Predictor** card on the dashboard (`/api/symptom-predict`).

## Data

- **Source:** "Diseases and Symptoms Dataset" on Kaggle (user `dhivyeshrk`), file
  `Final_Augmented_dataset_Diseases_and_Symptoms.csv`: 246,945 cases, 773 diseases, 377 binary symptom columns.
  The 190 MB file is **not** committed. Download it and pass its path to the training script.
- **What it is:** a public, augmented symptom/disease table. It is **not** hospital or EHR data and has not been
  clinically validated.
- **Cleaning (246,945 → 184,454 cases):**
  1. Dropped exact duplicate cases (57,298 rows). Left in, copies of the same case would land in
     both train and test and inflate accuracy.
  2. Kept diseases with at least 50 unique cases → **413 diseases** (the rest are too rare to learn or test).
  3. Dropped symptoms that never occur → **308 symptoms**.
- **Split:** stratified 80/20 train/test (seed 42), with 10% of train held out to calibrate probabilities.
  Train 132,806 / validation 14,757 / test 36,891.

## Results (held-out test set, 36,891 cases)

| Model | Top-1 | Top-3 | Top-5 | Macro-F1 | Calibration error (ECE) | Only 2–3 symptoms reported: top-1 / top-3 |
|---|---|---|---|---|---|---|
| Majority-class guess (floor) | 0.7% | 2.0% | 3.3% | 0.000 | 0.000 | n/a |
| Bernoulli Naive Bayes | 84.3% | 95.4% | 97.8% | 0.835 | 0.018 | 45.6% / 72.1% |
| Logistic regression | 83.9% | 95.4% | 97.8% | 0.832 | 0.031 | 45.3% / 72.1% |
| **Logistic regression, trained on thinned cases (shipped)** | 83.8% | 95.2% | 97.6% | 0.838 | 0.015 | 49.2% / 75.7% |
| Random forest (20 trees) | 81.4% | 94.4% | 97.2% | 0.799 | 0.275 | 45.7% / 72.7% |
| Neural network (1 hidden layer, 256) | 83.6% | 95.2% | 97.8% | 0.828 | 0.034 | 45.1% / 72.0% |

Reading the table:

- Every real model is far above the 0.7% floor, and they all land close together at about 81–84% top-1.
  Two reasons: the label set is hard (413 diseases), and some different diseases have **identical symptom lists** in
  the data, which caps what any model can reach. A more complex model (random forest, neural network) did not beat
  the simpler ones.
- **Partial input is the real test.** People report a few symptoms, not a full list. With only 2–3 reported symptoms
  every model falls to about 45–49% top-1, because few symptoms fit many diseases.
  Training logistic regression on randomly *thinned* copies of each case (keeping a random subset of symptoms) raised that
  to 49.2% top-1 / 75.7% top-3 without hurting full-case accuracy. That is why it is the shipped model.
- The shipped model's probabilities are temperature-calibrated on partial inputs. On 2–5 reported symptoms
  (36,059 test cases): top-1 61.5%, top-3 83.2%, calibration error 0.032.

Most common mistakes are between clinically similar conditions, which is reassuring:

- noninfectious gastroenteritis → infectious gastroenteritis (72)
- infectious gastroenteritis → noninfectious gastroenteritis (42)
- pneumonia → acute bronchospasm (38)
- skin polyp → skin disorder (38)
- dry eye of unknown cause → corneal disorder (35)
- schizophrenia → psychotic disorder (34)
- cholecystitis → gallstone (34)
- acute bronchitis → chronic obstructive pulmonary disease (copd) (32)

## Typing symptoms in your own words

People do not think in "eye redness" or "coryza", so the card accepts free text ("my eyes are red and itchy, I have a
headache") and matches it to the model's symptoms (`/api/symptom-extract`). The list itself cannot grow: only 328 of the
dataset's 377 symptom columns ever occur in any case, and 308 survive our cleaning.

Two layers, both checked against the model's symptom list (anything else is discarded):
1. **AI model** (the app's existing OpenRouter connection, no new key) picks the closest names, ignoring symptoms the
   person denies ("no fever").
2. **Keyword fallback** (`lib/symptom-model/extract.ts`) when the AI is unavailable: a dictionary of everyday wording
   plus word matching against the names, with negation handled. It never needs a key.

Whichever way it is understood, the matches show as removable chips, so the person can see and correct them. The raw
words also go through the emergency red-flag check, so "crushing chest pain" warns even if no symptom matched.

`npx tsx scripts/check-symptom-extract.ts` tests the keyword layer (the AI layer needs a live key). On 26 phrases used
while building it, 26 are exactly right. On a separate set of 20 phrases written beforehand and scored once, **18 were
exactly right, precision 100% and recall 94%**; the two misses were then added to the dictionary and the set now scores 19/20 (two phrases that share one word, as in "eyes are watering and pink", can still lose one). Known limits:
negation is clause-based (a negator cancels symptoms after it in the same clause), the dictionary covers about a
hundred phrasings, and the AI layer's accuracy has not been measured here.

## Limitations (please read)

- The data is **augmented/synthetic-style**, not real patient records. Accuracy here says the model learned the dataset,
  not that it is clinically accurate.
- There is **no prevalence information**. A rare serious condition and a common mild one with the same symptoms get
  the same standing, so e.g. cold-like symptoms do not rank "common cold" first. Percentages are relative likelihoods
  among the 413 modelled conditions, not real-world probabilities.
- Symptoms not reported are treated as absent. The model knows only 308 symptoms.
- Educational decision support, not a diagnosis. The UI says so and reuses the platform's red-flag emergency detector.

## Reproduce

```bash
pip install -r ml/requirements.txt
# all baselines + export the shipped model (about 20 minutes; random forest and logistic regression are the slow ones)
python ml/train_symptom_model.py --csv path/to/Final_Augmented_dataset_Diseases_and_Symptoms.csv --export lr_thin
# check the TypeScript model reproduces the Python one
npx tsx scripts/check-symptom-model.ts
```

Outputs: `lib/symptom-model/model.json` (the exported weights, used at runtime with no ML library),
`ml/results/symptom_model_metrics.json` (all numbers above) and `ml/results/golden_cases.json` (25 cases the
TypeScript implementation must match).
