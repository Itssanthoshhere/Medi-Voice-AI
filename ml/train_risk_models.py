"""
Personalised health-risk models: data prep, baseline comparison, evaluation, JSON export.

Two models, both logistic regression exported as plain weights so the app needs no ML library:
  heart    10-year coronary heart disease risk   <- Framingham Heart Study (Kaggle: framingham.csv)
  diabetes diabetes risk (screening)             <- CDC BRFSS 2015 survey (Kaggle: diabetes_binary_health_indicators_BRFSS2015.csv)

Both are research datasets, not a validated clinical tool. See ml/RISK_MODELS.md.

Usage (from repo root):
  python ml/train_risk_models.py --framingham path/framingham.csv --brfss path/diabetes_binary_health_indicators_BRFSS2015.csv
"""
import argparse, json, os
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold, train_test_split

SEED = 42
HERE = os.path.dirname(os.path.abspath(__file__))

# id, label, unit, kind. "binary" features are 0/1, "ordinal" are small integer scales, "continuous" are measured.
HEART_FEATURES = [
    ("age", "Age", "years", "continuous"),
    ("male", "Male sex", "", "binary"),
    ("sysBP", "Systolic blood pressure", "mmHg", "continuous"),
    ("diaBP", "Diastolic blood pressure", "mmHg", "continuous"),
    ("totChol", "Total cholesterol", "mg/dL", "continuous"),
    ("glucose", "Blood glucose", "mg/dL", "continuous"),
    ("BMI", "Body mass index", "kg/m²", "continuous"),
    ("heartRate", "Resting heart rate", "bpm", "continuous"),
    ("currentSmoker", "Current smoker", "", "binary"),
    ("BPMeds", "On blood-pressure medication", "", "binary"),
    ("diabetes", "Diagnosed diabetes", "", "binary"),
]
DIABETES_FEATURES = [
    ("Age", "Age group (1 = 18-24 ... 13 = 80+)", "", "ordinal"),
    ("Sex", "Male sex", "", "binary"),
    ("BMI", "Body mass index", "kg/m²", "continuous"),
    ("HighBP", "High blood pressure", "", "binary"),
    ("HighChol", "High cholesterol", "", "binary"),
    ("GenHlth", "Self-rated general health (1 = excellent ... 5 = poor)", "", "ordinal"),
    ("HeartDiseaseorAttack", "Heart disease or heart attack", "", "binary"),
    ("DiffWalk", "Difficulty walking or climbing stairs", "", "binary"),
]
# Used only to show how much the compact feature set gives up versus every survey question.
DIABETES_ALL = ["HighBP", "HighChol", "CholCheck", "BMI", "Smoker", "Stroke", "HeartDiseaseorAttack", "PhysActivity",
                "Fruits", "Veggies", "HvyAlcoholConsump", "AnyHealthcare", "NoDocbcCost", "GenHlth", "MentHlth",
                "PhysHlth", "DiffWalk", "Sex", "Age", "Education", "Income"]


def ece(p, y, bins=10):
    edges = np.linspace(0, 1, bins + 1)
    idx = np.clip(np.digitize(p, edges[1:-1]), 0, bins - 1)
    tot = 0.0
    for b in range(bins):
        m = idx == b
        if m.any():
            tot += m.mean() * abs(y[m].mean() - p[m].mean())
    return float(tot)


def metrics(p, y):
    top = np.argsort(-p)[: max(1, len(p) // 10)]
    return dict(auc=float(roc_auc_score(y, p)), avg_precision=float(average_precision_score(y, p)),
                brier=float(brier_score_loss(y, p)), ece=ece(p, y),
                top_decile_capture=float(y[top].sum() / max(1, y.sum())))


class Prep:
    """Median-impute, clip to the 1st-99th percentile, standardise. Fitted on training data only."""

    def fit(self, X):
        self.median = np.nanmedian(X, axis=0)
        Xi = np.where(np.isnan(X), self.median, X)
        self.lo, self.hi = np.percentile(Xi, 1, axis=0), np.percentile(Xi, 99, axis=0)
        Xc = np.clip(Xi, self.lo, self.hi)
        self.mean, self.std = Xc.mean(axis=0), Xc.std(axis=0)
        self.std[self.std == 0] = 1.0
        return self

    def transform(self, X):
        Xi = np.where(np.isnan(X), self.median, X)
        return (np.clip(Xi, self.lo, self.hi) - self.mean) / self.std


def lr():
    return LogisticRegression(max_iter=1000, C=1.0)


def candidates(extra_trees=True):
    c = {"logistic_regression": lr}
    c["random_forest"] = lambda: RandomForestClassifier(n_estimators=200, min_samples_leaf=30, n_jobs=-1, random_state=SEED)
    c["gradient_boosting"] = lambda: HistGradientBoostingClassifier(max_depth=3, learning_rate=0.08, max_iter=200,
                                                                     random_state=SEED)
    return c


def run(name, X, y, feats, cv_folds, all_X=None):
    """Compare baselines on a stratified hold-out (and CV on the training part), then fit the shipped model."""
    cols = [f[0] for f in feats]
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, stratify=y, random_state=SEED)
    prep = Prep().fit(Xtr)
    Ztr, Zte = prep.transform(Xtr), prep.transform(Xte)
    out = dict(rows=int(len(y)), positives=int(y.sum()), base_rate=float(y.mean()), train=int(len(ytr)), test=int(len(yte)),
               features=cols, models={})

    # baselines
    out["models"]["base_rate_only"] = metrics(np.full(len(yte), ytr.mean()), yte)
    age_i = cols.index("age" if "age" in cols else "Age")
    age_only = lr().fit(Ztr[:, [age_i]], ytr)
    out["models"]["age_only_logistic"] = metrics(age_only.predict_proba(Zte[:, [age_i]])[:, 1], yte)
    for label, make in candidates().items():
        m = make().fit(Ztr, ytr)
        res = metrics(m.predict_proba(Zte)[:, 1], yte)
        aucs = []
        for a, b in StratifiedKFold(cv_folds, shuffle=True, random_state=SEED).split(Ztr, ytr):
            mm = make().fit(Ztr[a], ytr[a])
            aucs.append(roc_auc_score(ytr[b], mm.predict_proba(Ztr[b])[:, 1]))
        res["cv_auc_mean"], res["cv_auc_std"] = float(np.mean(aucs)), float(np.std(aucs))
        out["models"][label] = res
        print(name, label, {k: round(v, 4) for k, v in res.items()}, flush=True)
    if all_X is not None:  # same logistic model, every survey question
        A_tr, A_te, _, _ = train_test_split(all_X, y, test_size=0.2, stratify=y, random_state=SEED)
        pa = Prep().fit(A_tr)
        ma = lr().fit(pa.transform(A_tr), ytr)
        out["models"]["logistic_all_21_questions"] = metrics(ma.predict_proba(pa.transform(A_te))[:, 1], yte)

    # shipped model: logistic regression (interpretable, exports as weights)
    final = lr().fit(Ztr, ytr)
    p_te = final.predict_proba(Zte)[:, 1]
    # sanity: manual sigmoid on the exported weights must equal sklearn
    z = final.intercept_[0] + Zte @ final.coef_[0]
    assert np.allclose(1 / (1 + np.exp(-z)), p_te, atol=1e-9)
    out["shipped"] = dict(model="logistic_regression", **metrics(p_te, yte))
    spec = dict(
        baseRate=float(ytr.mean()), intercept=float(final.intercept_[0]),
        features=[dict(id=f[0], label=f[1], unit=f[2], kind=f[3], median=float(prep.median[i]), lo=float(prep.lo[i]),
                       hi=float(prep.hi[i]), mean=float(prep.mean[i]), std=float(prep.std[i]), coef=float(final.coef_[0][i]))
                  for i, f in enumerate(feats)])
    rng = np.random.default_rng(SEED)
    gi = rng.choice(len(Xte), 20, replace=False)
    golden = [dict(inputs={c: (None if np.isnan(Xte[i][j]) else float(Xte[i][j])) for j, c in enumerate(cols)},
                   risk=round(float(p_te[i]), 5)) for i in gi]
    return out, spec, golden


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--framingham", required=True)
    ap.add_argument("--brfss", required=True)
    a = ap.parse_args()

    f = pd.read_csv(a.framingham)
    fx = f[[c[0] for c in HEART_FEATURES]].astype(float).values
    heart, heart_spec, heart_golden = run("heart", fx, f["TenYearCHD"].values.astype(int), HEART_FEATURES, cv_folds=5)

    b = pd.read_csv(a.brfss)
    bx = b[[c[0] for c in DIABETES_FEATURES]].astype(float).values
    diab, diab_spec, diab_golden = run("diabetes", bx, b["Diabetes_binary"].values.astype(int), DIABETES_FEATURES,
                                       cv_folds=3, all_X=b[DIABETES_ALL].astype(float).values)

    os.makedirs(os.path.join(HERE, "results"), exist_ok=True)
    with open(os.path.join(HERE, "results", "risk_model_metrics.json"), "w") as fh:
        json.dump(dict(seed=SEED, heart=heart, diabetes=diab), fh, indent=1)
    with open(os.path.join(HERE, "results", "risk_golden_cases.json"), "w") as fh:
        json.dump(dict(heart=heart_golden, diabetes=diab_golden), fh, indent=1)
    mdir = os.path.join(HERE, "..", "lib", "risk-model")
    os.makedirs(mdir, exist_ok=True)
    with open(os.path.join(mdir, "models.json"), "w") as fh:
        json.dump(dict(heart=heart_spec, diabetes=diab_spec), fh, indent=1)
    print("done")


if __name__ == "__main__":
    main()
