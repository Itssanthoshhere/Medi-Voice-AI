# Personal health-risk models (`ml/train_risk_models.py`)

Two machine-learning models estimate a person's **10-year risk of coronary heart disease** and their **risk of
diabetes**. They power the *Personal Health Risk* card on the Vitals and Timeline pages (`/api/risk-assess`). Both are
logistic regressions, so each result can be explained factor by factor, and both export as plain weights
(`lib/risk-model/models.json`) that run in TypeScript with no ML library.

## Data

| | Heart disease | Diabetes |
|---|---|---|
| Source | Framingham Heart Study extract (Kaggle, `framingham.csv`) | CDC BRFSS 2015 health survey (Kaggle, `diabetes_binary_health_indicators_BRFSS2015.csv`) |
| People | 4,238 | 253,680 |
| Outcome | Coronary heart disease within 10 years | Diagnosed diabetes |
| Outcome rate | 15.2% | 13.9% |
| Inputs used | 11: age, male, sysBP, diaBP, totChol, glucose, BMI, heartRate, currentSmoker, BPMeds, diabetes | 8: Age, Sex, BMI, HighBP, HighChol, GenHlth, HeartDiseaseorAttack, DiffWalk |
| Split | stratified 80/20 hold-out (848 test) plus 5-fold CV | stratified 80/20 hold-out (50,736 test) plus 3-fold CV |

Inputs were chosen to match what the app can supply (vitals, profile, lab reports) or ask for. Missing values are
replaced by the training median and clipped to the 1st-99th percentile; the card shows which inputs were assumed.
Preprocessing is fitted on training data only. Income, education and healthcare-access columns in the survey were left
out on purpose, since they are social proxies rather than health measures.

The survey data contains repeated answer patterns (24k identical rows) because 21 yes/no-style questions repeat across
different respondents. These were kept, since removing them would distort the true outcome rate.

## Results (hold-out set)

AUC is the chance the model ranks a person who developed the condition above one who did not (0.5 = guessing).
"Top 10% capture" is the share of all cases found in the 10% of people given the highest risk.

**Heart disease**

| Model | AUC | CV AUC | Avg. precision | Brier | Calibration error | Top 10% capture |
|---|---|---|---|---|---|---|
| Always predict the average risk | 0.500 | n/a | 0.152 | 0.129 | 0.000 | 9% |
| Age only (logistic) | 0.642 | n/a | 0.224 | 0.126 | 0.017 | 14% |
| **Logistic regression (shipped)** | 0.699 | 0.728 ± 0.024 | 0.302 | 0.122 | 0.029 | 22% |
| Random forest | 0.675 | 0.716 ± 0.023 | 0.259 | 0.123 | 0.017 | 22% |
| Gradient boosting | 0.666 | 0.693 ± 0.023 | 0.249 | 0.128 | 0.037 | 22% |

**Diabetes**

| Model | AUC | CV AUC | Avg. precision | Brier | Calibration error | Top 10% capture |
|---|---|---|---|---|---|---|
| Always predict the average risk | 0.500 | n/a | 0.139 | 0.120 | 0.000 | 10% |
| Age only (logistic) | 0.648 | n/a | 0.192 | 0.117 | 0.019 | 14% |
| **Logistic regression (shipped)** | 0.816 | 0.820 ± 0.002 | 0.399 | 0.100 | 0.013 | 32% |
| Random forest | 0.819 | 0.823 ± 0.002 | 0.412 | 0.099 | 0.004 | 33% |
| Gradient boosting | 0.822 | 0.826 ± 0.002 | 0.416 | 0.098 | 0.004 | 33% |
| Logistic regression, all 21 survey questions | 0.821 | n/a | 0.405 | 0.099 | 0.014 | 33% |

Reading the tables:
- The shipped logistic regression beats the age-only baseline clearly (heart 0.64 -> 0.70, diabetes 0.65 -> 0.82) and is well calibrated, so a displayed 20% means roughly 20% in the data.
- More complex models did not help on the heart data (small sample, 644 cases) and added only
  about 0.006 AUC on the survey data, which is not worth losing the explanation. Dropping from 21 survey questions to
  the 8 used loses 0.004 AUC.
- The heart hold-out is small, so its single-split AUC is noisy. Cross-validated AUC (0.73 ± 0.02) is the better guide. This is in line with published
  results for Framingham-style models.
- Strongest drivers (per one standard deviation): heart: age (+0.56), systolic blood pressure (+0.36), male sex (+0.28), current smoker (+0.20), blood glucose (+0.12); diabetes: self-rated general health (+0.57), body mass index (+0.48), age group (+0.44), high blood pressure (+0.37), high cholesterol (+0.29).

## Limits (please read)

- **Research datasets, not a clinical tool.** The estimates have not been validated against patients of this app.
- **Different populations.** Framingham is mostly white US adults from a few decades ago. The CDC survey is US adults who
  reported their own health, so its inputs are self-reported, not measured.
- **Bands are relative.** "Lower / moderate / higher" are cut-offs on each model's output (heart 10% / 20%, diabetes
  10% / 25%), tied to these datasets' average risk. They are not clinical risk categories.
- **Population risk, not individual fate.** The percentage describes people with similar inputs in the study.
- **Blood glucose** is not a question in the survey, so it cannot feed the diabetes model. The card checks it against
  standard diagnostic cut-offs and shows a note instead.
- **Heart-rate and some inputs add little.** They are kept because the app already records them.
- The card says "screening aid, not a diagnosis" and nothing here replaces a doctor.

## How the card turns app data into model inputs

- **High blood pressure (diabetes model):** the survey asks whether a doctor has said you have high blood pressure. The
  card counts a reading of 140/90 or higher, or any blood-pressure medication, as "yes". A single reading of 130/80 does
  not count, because it would double the diabetes estimate on one measurement.
- **Glucose (heart model):** not pre-filled from the vitals log, because vitals can be recorded after a meal. A
  post-meal 160 mg/dL would raise the heart estimate by about 60% compared with a fasting 85. Enter a fasting value.
- **Age:** the heart estimate is only given for ages 32 to 70, the range the study covered. Other inputs far outside the
  studied range are capped, and the card says so.
- **Existing conditions:** someone who reports diabetes or heart disease gets no estimate for that condition, because
  both models predict who will develop it.

## Reproduce

```bash
pip install -r ml/requirements.txt
python ml/train_risk_models.py --framingham path/framingham.csv --brfss path/diabetes_binary_health_indicators_BRFSS2015.csv
npx tsx scripts/check-risk-model.ts   # TypeScript output must match Python on 40 golden cases
```

Outputs: `lib/risk-model/models.json` (weights, used at runtime), `ml/results/risk_model_metrics.json` (all numbers above)
and `ml/results/risk_golden_cases.json`.
