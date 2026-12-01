"""
Symptom -> disease model: data cleaning, baseline comparison, evaluation, JSON export.

Data: "Diseases and Symptoms Dataset" (Kaggle, dhivyeshrk), file
Final_Augmented_dataset_Diseases_and_Symptoms.csv. It is a public, augmented
symptom/disease table (one row = one case, 377 binary symptom columns). It is NOT
hospital EHR data and has not been clinically validated.

Usage (from repo root):
  python ml/train_symptom_model.py --csv <path to csv> --export lr_thin
  python ml/train_symptom_model.py --csv <path> --models nb,lr --max-rows 20000   # quick smoke test
"""
import argparse, json, time, os
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import BernoulliNB
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import f1_score

SEED = 42
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results")


def load(csv, min_rows, max_rows):
    df = pd.read_csv(csv)
    n_raw = len(df)
    df = df.drop_duplicates()  # exact duplicate cases would leak between train and test
    n_unique = len(df)
    counts = df.iloc[:, 0].value_counts()
    keep = counts[counts >= min_rows].index
    df = df[df.iloc[:, 0].isin(keep)]
    if max_rows and len(df) > max_rows:
        df = df.sample(max_rows, random_state=SEED)
    y = df.iloc[:, 0].astype(str).values
    X = df.iloc[:, 1:].astype(np.uint8)
    used = X.columns[X.sum() > 0]  # drop symptoms that never occur
    X = X[used]
    info = dict(rows_raw=n_raw, rows_after_dedup=n_unique, diseases_raw=int(counts.size),
                min_rows_per_disease=min_rows, rows_used=len(df), diseases_used=int(len(set(y))),
                symptoms_used=int(X.shape[1]))
    return X.values.astype(np.float32), y, list(used), info


def topk_acc(proba, y_idx, k):
    top = np.argpartition(-proba, k - 1, axis=1)[:, :k]
    return float(np.mean([y_idx[i] in top[i] for i in range(len(y_idx))]))


def softmax(z, t=1.0):
    z = z / t
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def ece(proba, y_idx, bins=10):
    conf = proba.max(axis=1)
    hit = (proba.argmax(axis=1) == y_idx).astype(float)
    edges = np.linspace(0, 1, bins + 1)
    total = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            total += m.mean() * abs(hit[m].mean() - conf[m].mean())
    return float(total)


def nb_parts(m):
    """Bernoulli NB as base + per-symptom delta, so a user only needs the symptoms they report."""
    flp = m.feature_log_prob_                      # log P(symptom=1 | disease)
    log_absent = np.log1p(-np.exp(flp))            # log P(symptom=0 | disease)
    return log_absent.sum(axis=1), flp - log_absent  # base[d], delta[d][j]


def thin(X, y, copies, rng):
    """Training augmentation: add copies of each case keeping a random subset of its symptoms."""
    rows, labels = [X], [y]
    for _ in range(copies):
        Z = np.zeros_like(X)
        for r, x in enumerate(X):
            on = np.flatnonzero(x)
            if len(on):
                Z[r, rng.choice(on, rng.integers(1, len(on) + 1), replace=False)] = 1
        rows.append(Z); labels.append(y)
    return np.vstack(rows), np.concatenate(labels)


def reveal_subset(Xte, yte, rng, lo=2, hi=3):
    """Imitate a user who reports only 2-3 of a case's symptoms."""
    rows, labels = [], []
    for x, y in zip(Xte, yte):
        on = np.flatnonzero(x)
        if len(on) <= lo:
            continue
        k = rng.integers(lo, min(hi, len(on)) + 1)
        z = np.zeros_like(x)
        z[rng.choice(on, k, replace=False)] = 1
        rows.append(z); labels.append(y)
    return np.array(rows), np.array(labels)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", required=True)
    ap.add_argument("--min-rows", type=int, default=50, help="min unique cases per disease")
    ap.add_argument("--max-rows", type=int, default=0)
    ap.add_argument("--models", default="majority,nb,lr,lr_thin,rf,mlp")
    ap.add_argument("--export", default="", help="lr_thin | nb: write lib/symptom-model/model.json")
    a = ap.parse_args()

    X, y, symptoms, info = load(a.csv, a.min_rows, a.max_rows)
    diseases = sorted(set(y))
    d_idx = {d: i for i, d in enumerate(diseases)}
    yi = np.array([d_idx[v] for v in y])
    Xtr, Xte, ytr, yte = train_test_split(X, yi, test_size=0.2, stratify=yi, random_state=SEED)
    Xtr, Xva, ytr, yva = train_test_split(Xtr, ytr, test_size=0.1, stratify=ytr, random_state=SEED)
    info.update(train=len(Xtr), val=len(Xva), test=len(Xte))
    print(info, flush=True)

    # Every model sees all classes (stratified split); a class missing from train would break indexing.
    assert len(np.unique(ytr)) == len(diseases)

    factories = {
        "majority": None,
        "nb": lambda: BernoulliNB(alpha=1.0, fit_prior=False),  # uniform prior: dataset counts are not real prevalence
        "lr": lambda: LogisticRegression(max_iter=150, C=1.0),
        "lr_thin": lambda: LogisticRegression(max_iter=100, C=1.0),  # trained on thinned cases (see below)
        "rf": lambda: RandomForestClassifier(n_estimators=20, min_samples_leaf=5, n_jobs=-1, random_state=SEED),
        "mlp": lambda: MLPClassifier(hidden_layer_sizes=(256,), early_stopping=True, n_iter_no_change=4,
                                     max_iter=60, random_state=SEED),
    }
    SUBSET = reveal_subset(Xte, yte, np.random.default_rng(SEED))
    results, fitted = {}, {}
    for name in a.models.split(","):
        t0 = time.time()
        if name == "majority":
            prior = np.bincount(ytr, minlength=len(diseases)) / len(ytr)
            proba = np.tile(prior, (len(yte), 1))
        else:
            m = factories[name]()
            if name == "lr_thin":
                m.fit(*thin(Xtr, ytr, 2, np.random.default_rng(SEED)))
            else:
                m.fit(Xtr, ytr)
            fitted[name] = m
            proba = m.predict_proba(Xte)
        fit_s = time.time() - t0
        pred = proba.argmax(axis=1)
        results[name] = dict(
            top1=float((pred == yte).mean()), top3=topk_acc(proba, yte, 3), top5=topk_acc(proba, yte, 5),
            macro_f1=float(f1_score(yte, pred, average="macro", zero_division=0)),
            ece=ece(proba, yte), seconds=round(fit_s, 1))
        if name != "majority":
            Xs, ys = SUBSET
            ps = fitted[name].predict_proba(Xs)
            results[name]["reveal_2_3_symptoms"] = dict(top1=float((ps.argmax(1) == ys).mean()),
                                                        top3=topk_acc(ps, ys, 3), n=len(ys))
        print(name, results[name], flush=True)

    metrics_path = os.path.join(OUT, "symptom_model_metrics.json")
    prev = json.load(open(metrics_path)) if os.path.exists(metrics_path) else {}
    merged = {**prev.get("results", {}), **results}
    out = dict(data=info, seed=SEED, results=merged)

    if a.export:
        if a.export not in ("nb", "lr_thin"):
            raise SystemExit("--export must be nb or lr_thin")
        m = fitted[a.export]
        if a.export == "nb":
            base, delta = nb_parts(m)
        else:  # logistic regression: logits = intercept + sum of the reported symptoms' weights
            base, delta = m.intercept_, m.coef_
        assert list(m.classes_) == list(range(len(diseases)))

        def logits(X):
            return base + X @ delta.T

        # sanity: our decomposition must agree with sklearn
        assert (logits(Xte[:500]).argmax(1) == m.predict(Xte[:500])).all()
        # Probabilities are shown for partial symptom lists, so calibrate the temperature on those.
        Xv_p, yv_p = reveal_subset(Xva, yva, np.random.default_rng(SEED), 2, 5)
        Xt_p, yt_p = reveal_subset(Xte, yte, np.random.default_rng(SEED + 1), 2, 5)
        temp = min([0.5 + 0.25 * i for i in range(0, 60)],
                   key=lambda t: -np.log(softmax(logits(Xv_p), t)[np.arange(len(yv_p)), yv_p] + 1e-12).mean())
        test_p = softmax(logits(Xte), temp)
        part_p = softmax(logits(Xt_p), temp)
        out["export"] = dict(model=a.export, temperature=round(temp, 2),
                             top1=float((test_p.argmax(1) == yte).mean()), top3=topk_acc(test_p, yte, 3),
                             ece_full_cases=ece(test_p, yte),
                             reveal_2_5=dict(top1=float((part_p.argmax(1) == yt_p).mean()),
                                             top3=topk_acc(part_p, yt_p, 3), ece=ece(part_p, yt_p), n=len(yt_p)))
        pred = test_p.argmax(1)
        pairs = pd.Series([(diseases[t], diseases[p]) for t, p in zip(yte, pred) if t != p]).value_counts().head(15)
        out["export"]["most_confused"] = [dict(true=t, predicted=p, count=int(c)) for (t, p), c in pairs.items()]
        model = dict(type=a.export, temperature=round(temp, 2), base=np.round(base, 4).tolist(),
                     delta=np.round(delta, 4).tolist(), symptoms=symptoms, diseases=diseases)
        mdir = os.path.join(os.path.dirname(OUT), "..", "lib", "symptom-model")
        os.makedirs(mdir, exist_ok=True)
        with open(os.path.join(mdir, "model.json"), "w") as f:
            json.dump(model, f, separators=(",", ":"))
        # golden cases: the TypeScript implementation must reproduce these
        rng = np.random.default_rng(SEED)
        gi = rng.choice(len(Xte), 25, replace=False)
        gp = softmax(logits(Xte[gi]), temp)
        golden = [dict(symptoms=[symptoms[j] for j in np.flatnonzero(Xte[i])],
                       top3=[[diseases[k], round(float(gp[r][k]), 4)] for k in np.argsort(-gp[r])[:3]])
                  for r, i in enumerate(gi)]
        with open(os.path.join(OUT, "golden_cases.json"), "w") as f:
            json.dump(golden, f, indent=1)

    with open(metrics_path, "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()
