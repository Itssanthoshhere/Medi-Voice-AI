"use client";

import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Brain, Loader2, Search, X, AlertTriangle } from "lucide-react";

type Prediction = {
  disease: string;
  probability: number;
  specialist: string;
  doctorName?: string;
};

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

export default function SymptomPredictor() {
  const [vocabulary, setVocabulary] = useState<string[]>([]);
  const [maxSymptoms, setMaxSymptoms] = useState(12);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<Prediction[] | null>(null);
  const [emergency, setEmergency] = useState(false);

  useEffect(() => {
    axios
      .get("/api/symptom-predict")
      .then((res) => {
        setVocabulary(res.data.symptoms || []);
        setMaxSymptoms(res.data.maxSymptoms || 12);
      })
      .catch(() => setError("Could not load the symptom list."));
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return vocabulary.filter((s) => s.includes(q) && !selected.includes(s)).slice(0, 8);
  }, [query, vocabulary, selected]);

  const add = (s: string) => {
    if (selected.length >= maxSymptoms) return;
    setSelected((prev) => [...prev, s]);
    setQuery("");
    setResults(null);
  };

  const remove = (s: string) => {
    setSelected((prev) => prev.filter((x) => x !== s));
    setResults(null);
  };

  const run = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await axios.post("/api/symptom-predict", { symptoms: selected });
      setResults(res.data.predictions);
      setEmergency(Boolean(res.data.emergency));
    } catch (e: any) {
      setError(e?.response?.data?.error || "Prediction failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200/60 shadow-xs space-y-5">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-red-50 text-[#a4161a]">
          <Brain className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-extrabold text-xl text-gray-900 tracking-tight">
            ML Symptom <span className="italic font-serif font-normal text-[#a4161a]">Predictor</span>
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Search and add at least 2 symptoms. A machine-learning model trained on a public disease-symptom dataset ranks the
            conditions they most resemble.
          </p>
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type a symptom, e.g. fever, cough, back pain"
          className="w-full pl-9 pr-3 py-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:border-[#a4161a]"
        />
        {matches.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-md overflow-hidden">
            {matches.map((m) => (
              <li key={m}>
                <button
                  type="button"
                  onClick={() => add(m)}
                  className="w-full text-left px-4 py-2 text-sm hover:bg-red-50 hover:text-[#a4161a]"
                >
                  {titleCase(m)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-red-50 text-[#a4161a] border border-red-100"
            >
              {titleCase(s)}
              <button type="button" onClick={() => remove(s)} aria-label={`Remove ${s}`}>
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={selected.length < 2 || loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#a4161a] hover:bg-[#8b1116] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          Analyse symptoms
        </button>
        <span className="text-xs text-gray-400">
          {selected.length}/{maxSymptoms} selected
        </span>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {emergency && (
        <div className="flex items-start gap-2 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          One of your symptoms can be a medical emergency. If it is severe, sudden or getting worse, call emergency
          services now instead of relying on this tool.
        </div>
      )}

      {results && selected.length < 4 && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          With only {selected.length} symptoms many conditions look alike. Add any other symptoms you have for a more
          reliable ranking.
        </p>
      )}

      {results && (
        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Conditions your symptoms resemble</p>
      )}

      {results && (
        <ul className="space-y-3" aria-label="Conditions your symptoms resemble">
          {results.map((r) => (
            <li key={r.disease}>
              <div className="flex justify-between text-sm font-semibold text-gray-800">
                <span>{titleCase(r.disease)}</span>
                <span>{(r.probability * 100).toFixed(0)}%</span>
              </div>
              <div className="h-2 rounded-full bg-gray-100 mt-1 overflow-hidden">
                <div className="h-full bg-[#a4161a]" style={{ width: `${Math.max(2, r.probability * 100)}%` }} />
              </div>
              <p className="text-xs text-gray-500 mt-1">
                Suggested specialist: {r.doctorName ? `${r.doctorName} (${r.specialist})` : r.specialist}
              </p>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] text-gray-400 leading-relaxed">
        Educational decision support only, not a diagnosis. The model was trained on a public augmented dataset, not
        clinical records, and its percentages are relative likelihoods among the conditions it knows. Always consult a
        qualified doctor.
      </p>
    </div>
  );
}
