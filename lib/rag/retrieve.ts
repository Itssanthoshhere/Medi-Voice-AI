/**
 * Retrieval over the MedlinePlus corpus (lib/rag/corpus.json, built by scripts/rag/build_corpus.py).
 * BM25 keyword ranking with a title boost and a small lay-term lexicon, built in memory on first use.
 * No embedding service or new key needed.
 */
import raw from "./corpus.json";
import { stem } from "@/lib/text/stem";

interface Chunk {
  id: string;
  title: string;
  url: string;
  also: string[];
  text: string;
}
const corpus = raw as unknown as { source: string; generated: string; chunks: Chunk[] };

export interface Source {
  id: string;
  title: string;
  url: string;
  text: string;
  score: number;
}

const STOP = new Set(
  ("a an and are as at be been but by can could did do does for from had has have having how i if in into is it its " +
    "me my of on or our so than that the their them then there these they this to was we were what when where which " +
    "while who whom why will with would you your am im ive dont cant also very just get got feel feeling feels " +
    "really some any about after before over out up down").split(" "),
);

/**
 * Who the question is about. They say little about the condition, but a title like "Toddler Health" matches them
 * strongly and pushes the real topic down, so they are left out of a question's search words (unless nothing else is left).
 */
const PEOPLE = new Set(
  ["toddler", "baby", "infant", "child", "children", "kid", "son", "daughter", "father", "mother", "mom", "dad", "husband", "wife", "elderly"].map(
    (w) => stem(w),
  ),
);

export function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w) && w.length > 1).map(stem);
}

/** Everyday wording -> the clinical words health pages use. Added to the query, never to the documents. */
const LAY_TERMS: Record<string, string> = {
  pee: "urinary urination bladder",
  peeing: "urinary urination bladder",
  urinate: "urinary urination",
  poop: "bowel stool",
  stool: "bowel stool",
  tired: "fatigue",
  exhausted: "fatigue",
  throwing: "vomiting nausea",
  puke: "vomiting nausea",
  spins: "vertigo dizziness",
  spinning: "vertigo dizziness",
  welts: "hives",
  tummy: "abdominal stomach",
  belly: "abdominal stomach",
  sugar: "glucose diabetes",
  period: "menstruation menstrual",
  periods: "menstruation menstrual",
  sneezing: "allergy",
  itchy: "itching",
  breathless: "breathing shortness",
  wheezing: "asthma breathing",
  lump: "swelling",
  cramps: "pain",
};

/** Multi-word everyday phrasing -> clinical terms, for meaning a single word cannot carry. */
const LAY_PHRASES: [RegExp, string][] = [
  [/\bburning\b[^.]*\b(chest|throat)\b|\bchest\b[^.]*\bburn\w*\b/, "heartburn reflux gerd"],
  [/\blower back\b/, "back pain"],
  [/\b(forget\w*|memory|confus\w*)\b/, "dementia memory loss alzheimer"],
  [/\b(scaly|ring[- ]?shaped|round)\b[^.]*\b(patch|rash|spot)\b|\bring ?worm\b/, "ringworm tinea fungal infection"],
  [/\bstiff neck\b/, "meningitis"],
  [/\bblister\w*\b[^.]*\blip\b|\blip\b[^.]*\bblister\w*\b/, "cold sores"],
  [/\b(stand|standing|get|getting) up\b[^.]*\b(dizz\w*|faint\w*|light ?headed)\b|\b(dizz\w*|faint\w*|light ?headed)\b[^.]*\b(stand|standing|get|getting) up\b/, "low blood pressure dizziness"],
];

export interface RetrieverParams {
  k1: number;
  b: number;
  titleRepeat: number; // a match in the topic title counts this many times
  /**
   * Extra score when every word of a topic's title appears in the question ("back pain" -> Back Pain), scaled by how rare
   * those words are, so generic one-word titles ("Pain") do not outrank specific ones ("Quitting Smoking").
   */
  titleBonus: number;
  minCoverage: number; // chunks matching less than this share of the question's word weight are dropped
  lexicon: boolean;
}
export const DEFAULT_PARAMS: RetrieverParams = { k1: 2, b: 0.9, titleRepeat: 3, titleBonus: 0.25, minCoverage: 0.2, lexicon: true }; // tuned on the dev half of scripts/rag/eval-retrieval.ts

export function expandQuery(q: string): string {
  const lower = q.toLowerCase();
  const extra = [
    ...(lower.match(/[a-z]+/g) ?? []).map((w) => LAY_TERMS[w]),
    ...LAY_PHRASES.filter(([re]) => re.test(lower)).map(([, add]) => add),
  ].filter(Boolean);
  return extra.length ? `${q} ${extra.join(" ")}` : q;
}

interface Index {
  tf: Map<string, number>[];
  len: number[];
  title: Set<string>[];
  idf: Map<string, number>;
  avg: number;
}

const indexes = new Map<number, Index>();
function build(titleRepeat: number): Index {
  const tf: Map<string, number>[] = [];
  const len: number[] = [];
  const title: Set<string>[] = [];
  const df = new Map<string, number>();
  for (const c of corpus.chunks) {
    title.push(new Set(tokenize(c.title)));
    const toks = [
      ...Array(titleRepeat).fill(tokenize(c.title)).flat(),
      ...tokenize(c.also.join(" ")),
      ...tokenize(c.text),
    ];
    const m = new Map<string, number>();
    for (const t of toks) m.set(t, (m.get(t) ?? 0) + 1);
    for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    tf.push(m);
    len.push(toks.length);
  }
  const n = corpus.chunks.length;
  const idf = new Map<string, number>();
  for (const [t, d] of df) idf.set(t, Math.log(1 + (n - d + 0.5) / (d + 0.5)));
  return { tf, len, title, idf, avg: len.reduce((a, b) => a + b, 0) / n };
}

/**
 * Build a retriever. It returns the top matching chunks for a question, at most `perTopic` per health topic.
 * Chunks covering less than `params.minCoverage` of the question's word weight are dropped, so an off-topic
 * question returns [] rather than noise. Coverage is relative to question length, so short questions still work.
 */
export function createRetriever(params: RetrieverParams) {
  return function retrieve(query: string, k = 3, opts: { perTopic?: number } = {}): Source[] {
    const { perTopic = 2 } = opts;
    const all = Array.from(new Set(tokenize(params.lexicon ? expandQuery(query) : query)));
    const q = all.filter((w) => !PEOPLE.has(w));
    if (q.length === 0) q.push(...all);
    if (q.length === 0) return [];
    let ix = indexes.get(params.titleRepeat);
    if (!ix) indexes.set(params.titleRepeat, (ix = build(params.titleRepeat)));

    // Best possible score for this question: every term matched, weighted by how rare it is.
    // Words the corpus has never seen count as maximally informative, so non-medical words pull coverage down.
    const maxIdf = Math.log(1 + corpus.chunks.length);
    const ceiling = q.reduce((sum, t) => sum + (ix.idf.get(t) ?? maxIdf) * (params.k1 + 1), 0);

    const scored: { i: number; score: number }[] = [];
    for (let i = 0; i < ix.tf.length; i++) {
      let score = 0;
      for (const t of q) {
        const f = ix.tf[i].get(t);
        if (!f) continue;
        score +=
          (ix.idf.get(t) ?? 0) * ((f * (params.k1 + 1)) / (f + params.k1 * (1 - params.b + (params.b * ix.len[i]) / ix.avg)));
      }
      const t = ix.title[i];
      if (score > 0 && params.titleBonus && t.size > 0 && [...t].every((w) => q.includes(w))) score += params.titleBonus * [...t].reduce((sum, w) => sum + (ix.idf.get(w) ?? 0), 0);
      if (score > 0 && score / ceiling >= params.minCoverage) scored.push({ i, score });
    }
    scored.sort((a, b) => b.score - a.score);

    const perTopicCount = new Map<string, number>();
    const out: Source[] = [];
    for (const { i, score } of scored) {
      const c = corpus.chunks[i];
      const used = perTopicCount.get(c.title) ?? 0;
      if (used >= perTopic) continue;
      perTopicCount.set(c.title, used + 1);
      out.push({ id: c.id, title: c.title, url: c.url, text: c.text, score });
      if (out.length === k) break;
    }
    return out;
  };
}

export const retrieve = createRetriever(DEFAULT_PARAMS);
