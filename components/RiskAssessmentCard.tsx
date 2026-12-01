"use client";

import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { useUser } from "@clerk/nextjs";
import { Loader2, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";

type Factor = { id: string; label: string; value: number; unit: string; effect: number };
type Result = {
  ready: boolean;
  missingRequired: string[];
  risk?: number;
  band?: "lower" | "moderate" | "higher";
  baseRate: number;
  relativeToAverage?: number;
  assumed: string[];
  clamped?: string[];
  notApplicable?: string;
  raising: Factor[];
  lowering: Factor[];
};
type Member = { memberId: string; name: string; relationship: string; age?: number | null; gender?: string | null };

type Form = Record<string, string>;
const EMPTY: Form = {
  age: "", male: "", sysBP: "", diaBP: "", totChol: "", glucose: "", BMI: "", heartRate: "",
  currentSmoker: "", BPMeds: "", diabetes: "", heartDisease: "", diffWalk: "", generalHealth: "",
};

const ASSUMED_LABELS: Record<string, string> = {
  sysBP: "systolic blood pressure", diaBP: "diastolic blood pressure", totChol: "cholesterol", glucose: "blood glucose", BMI: "BMI",
  heartRate: "heart rate", currentSmoker: "smoking", BPMeds: "blood-pressure medication", diabetes: "diabetes diagnosis",
  HighBP: "high blood pressure", HighChol: "high cholesterol", GenHlth: "general health",
  HeartDiseaseorAttack: "heart disease history", DiffWalk: "difficulty walking", Sex: "sex", Age: "age",
};

const BAND_STYLE = {
  lower: "bg-emerald-50 text-emerald-700 border-emerald-200",
  moderate: "bg-amber-50 text-amber-700 border-amber-200",
  higher: "bg-red-50 text-red-700 border-red-200",
};

export default function RiskAssessmentCard() {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress;

  const [members, setMembers] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState("");
  const [form, setForm] = useState<Form>(EMPTY);
  const [prefilled, setPrefilled] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<{ heart: Result; diabetes: Result; glucoseNote: string | null } | null>(null);

  useEffect(() => {
    axios
      .get("/api/family-members")
      .then((res) => {
        const list: Member[] = Array.isArray(res.data) ? res.data : [];
        setMembers(list);
        setMemberId((list.find((m) => m.relationship === "Self") ?? list[0])?.memberId ?? "");
      })
      .catch(() => {});
  }, []);

  // Pre-fill from what the app already knows about the selected person. Everything stays editable.
  // A late response for a previous person is ignored, and when the same person is reloaded (the login finishing
  // after the page) only empty fields are filled, so nothing the user typed is overwritten.
  const loadedFor = useRef("");
  useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    const sameMember = loadedFor.current === memberId;
    const member = members.find((m) => m.memberId === memberId);
    const next: Form = { ...EMPTY };
    const filled: string[] = [];
    const set = (k: string, v: unknown, label: string) => {
      if (v === undefined || v === null || v === "" || Number.isNaN(v)) return;
      next[k] = String(v);
      filled.push(label);
    };
    if (member?.age) set("age", member.age, "age");
    const g = member?.gender?.toLowerCase();
    if (g === "male" || g === "female") set("male", g === "male" ? 1 : 0, "sex");

    (async () => {
      try {
        const res = await axios.get(`/api/vitals?familyMemberId=${encodeURIComponent(memberId)}`);
        const v = (Array.isArray(res.data) ? res.data : []).find((r: any) => r.bpSystolic);
        if (v) {
          set("sysBP", v.bpSystolic, "blood pressure");
          set("diaBP", v.bpDiastolic, "blood pressure");
          set("heartRate", v.heartRate, "heart rate");
        }
      } catch {}
      try {
        if (email) {
          const res = await axios.get(
            `/api/report-vault?email=${encodeURIComponent(email)}&familyMemberId=${encodeURIComponent(memberId)}`,
          );
          for (const rep of res.data?.reports ?? []) {
            const p = (rep.parameters ?? []).find(
              (x: any) => /total cholesterol|^cholesterol/i.test(String(x?.name)) && !/hdl|ldl|non/i.test(String(x?.name)),
            );
            const val = p ? parseFloat(String(p.value)) : NaN;
            if (val > 0) {
              set("totChol", val, "cholesterol (lab report)");
              break;
            }
          }
        }
      } catch {}
      if (cancelled) return;
      loadedFor.current = memberId;
      setForm((f) => (sameMember ? Object.fromEntries(Object.entries(next).map(([k, v]) => [k, f[k] === "" ? v : f[k]])) : next));
      setPrefilled(Array.from(new Set(filled)));
      if (!sameMember) setData(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [memberId, members, email]);

  const update = (k: string, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setData(null);
  };

  const run = async () => {
    setLoading(true);
    setError("");
    try {
      const body: Record<string, number> = {};
      for (const [k, v] of Object.entries(form)) if (v !== "") body[k] = Number(v);
      const res = await axios.post("/api/risk-assess", body);
      setData(res.data);
    } catch (e: any) {
      setError(e?.response?.data?.error || "Could not estimate risk. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const num = (k: string, label: string, unit: string, placeholder = "") => (
    <label className="text-xs font-semibold text-gray-600 space-y-1 block">
      {label} {unit && <span className="font-normal text-gray-400">({unit})</span>}
      <input
        type="number"
        value={form[k]}
        placeholder={placeholder}
        onChange={(e) => update(k, e.target.value)}
        className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:border-[#a4161a] font-normal"
      />
    </label>
  );
  const yesNo = (k: string, label: string) => (
    <label className="text-xs font-semibold text-gray-600 space-y-1 block">
      {label}
      <select
        value={form[k]}
        onChange={(e) => update(k, e.target.value)}
        className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:border-[#a4161a] font-normal bg-white"
      >
        <option value="">Not sure / skip</option>
        <option value="1">Yes</option>
        <option value="0">No</option>
      </select>
    </label>
  );

  const panel = (title: string, r: Result, horizon: string) => (
    <div className="rounded-2xl border border-gray-200 p-4 space-y-3 bg-white">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-gray-900 text-sm">{title}</h3>
        {r.ready && r.band && (
          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${BAND_STYLE[r.band]}`}>
            {r.band === "lower" ? "Lower" : r.band === "moderate" ? "Moderate" : "Higher"} estimate
          </span>
        )}
      </div>
      {r.notApplicable ? (
        <p className="text-xs text-gray-500">{r.notApplicable}</p>
      ) : !r.ready ? (
        <p className="text-xs text-gray-500">
          Add {r.missingRequired.map((m) => ASSUMED_LABELS[m] ?? (m === "male" ? "sex" : m === "sysBP" ? "systolic blood pressure" : m)).join(", ")} to see this estimate.
        </p>
      ) : (
        <>
          <p className="text-2xl font-extrabold text-gray-900">
            {(r.risk! * 100).toFixed(0)}%{" "}
            <span className="text-xs font-medium text-gray-500">{horizon}</span>
          </p>
          <p className="text-xs text-gray-500">
            About {r.relativeToAverage!.toFixed(1)}x the average person in the study ({(r.baseRate * 100).toFixed(0)}%).
          </p>
          {r.raising.length > 0 && (
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-gray-700 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-red-600" /> Raising your estimate
              </p>
              {r.raising.map((f) => (
                <p key={f.id} className="text-gray-600">
                  {f.label}: {f.value}
                  {f.unit ? ` ${f.unit}` : ""}
                </p>
              ))}
            </div>
          )}
          {r.lowering.length > 0 && (
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-gray-700 flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5 text-emerald-600" /> Lowering it
              </p>
              {r.lowering.map((f) => (
                <p key={f.id} className="text-gray-600">
                  {f.label}: {f.value}
                  {f.unit ? ` ${f.unit}` : ""}
                </p>
              ))}
            </div>
          )}
          {r.clamped && r.clamped.length > 0 && (
            <p className="text-[11px] text-amber-700">
              Unusually high or low values were capped to the range seen in the study: {r.clamped.map((a) => ASSUMED_LABELS[a] ?? a).join(", ")}.
            </p>
          )}
          {r.assumed.length > 0 && (
            <p className="text-[11px] text-gray-400">
              Typical values were assumed for: {r.assumed.map((a) => ASSUMED_LABELS[a] ?? a).join(", ")}. Fill them in for a
              more personal estimate.
            </p>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200/60 shadow-xs space-y-5">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-red-50 text-[#a4161a]">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-extrabold text-xl text-gray-900 tracking-tight">
            Personal Health <span className="italic font-serif font-normal text-[#a4161a]">Risk</span>
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Two machine-learning models estimate the 10-year risk of heart disease and the risk of diabetes from your
            vitals and health details. A screening aid, not a diagnosis.
          </p>
        </div>
      </div>

      {members.length > 1 && (
        <label className="text-xs font-semibold text-gray-600 block max-w-xs">
          Estimate for
          <select
            value={memberId}
            onChange={(e) => setMemberId(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-gray-300 bg-white font-normal"
          >
            {members.map((m) => (
              <option key={m.memberId} value={m.memberId}>
                {m.name} ({m.relationship})
              </option>
            ))}
          </select>
        </label>
      )}

      {prefilled.length > 0 && (
        <p className="text-[11px] text-gray-400">Pre-filled from your records: {prefilled.join(", ")}. You can edit any value.</p>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {num("age", "Age", "years")}
        <label className="text-xs font-semibold text-gray-600 space-y-1 block">
          Sex
          <select
            value={form.male}
            onChange={(e) => update("male", e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:border-[#a4161a] font-normal bg-white"
          >
            <option value="">Select</option>
            <option value="1">Male</option>
            <option value="0">Female</option>
          </select>
        </label>
        {num("sysBP", "Systolic BP", "mmHg")}
        {num("diaBP", "Diastolic BP", "mmHg")}
        {num("totChol", "Total cholesterol", "mg/dL")}
        {/* Not pre-filled: vitals readings can be taken after a meal, which would wrongly raise the heart estimate. */}
        {num("glucose", "Fasting glucose", "mg/dL")}
        {num("BMI", "BMI", "kg/m²")}
        {num("heartRate", "Heart rate", "bpm")}
        {yesNo("currentSmoker", "Smoker now?")}
        {yesNo("BPMeds", "On BP medication?")}
        {yesNo("diabetes", "Diagnosed diabetes?")}
        {yesNo("heartDisease", "Past heart disease or attack?")}
        {yesNo("diffWalk", "Trouble walking or stairs?")}
        <label className="text-xs font-semibold text-gray-600 space-y-1 block">
          General health
          <select
            value={form.generalHealth}
            onChange={(e) => update("generalHealth", e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 focus:outline-none focus:border-[#a4161a] font-normal bg-white"
          >
            <option value="">Skip</option>
            <option value="1">Excellent</option>
            <option value="2">Very good</option>
            <option value="3">Good</option>
            <option value="4">Fair</option>
            <option value="5">Poor</option>
          </select>
        </label>
      </div>

      <button
        type="button"
        onClick={run}
        disabled={loading || !form.age || form.male === ""}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[#a4161a] hover:bg-[#8b1116] disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
        Estimate my risk
      </button>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {data && (
        <div className="space-y-3">
          {data.glucoseNote && (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">{data.glucoseNote}</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {panel("Heart disease", data.heart, "chance over 10 years")}
            {panel("Diabetes", data.diabetes, "estimated risk")}
          </div>
        </div>
      )}

      <p className="text-[11px] text-gray-400 leading-relaxed">
        Heart estimate: trained on the Framingham Heart Study (US adults, 4,238 people). Diabetes estimate: trained on the CDC
        2015 health survey (253,680 people, self-reported). Percentages describe people in those studies, not you
        individually, and the bands are relative to those studies rather than clinical thresholds. Always discuss your
        health with a qualified doctor.
      </p>
    </div>
  );
}
