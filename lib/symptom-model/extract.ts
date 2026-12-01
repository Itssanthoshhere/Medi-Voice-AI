/**
 * Turns what a person types ("my eyes are red and itchy, no fever") into symptom names the model knows.
 *
 * Two layers, both validated against the model's vocabulary:
 *   1. The AI model (see /api/symptom-extract) picks the closest names. Its reply goes through parseLlmSymptoms.
 *   2. matchSymptoms below is the fallback when the AI is unavailable: a dictionary of everyday wording plus
 *      word matching against the names themselves, with negation ("no fever", "don't have a cough") handled.
 */
import { stem } from "@/lib/text/stem";

/** Everyday wording -> symptom names in the model's vocabulary. Unknown targets are ignored at run time. */
export const LEXICON: [RegExp, string[]][] = [
  // eyes
  [/\b(red|bloodshot|pink) (eye|eyes)\b|\bpink ?eye\b|\beyes? (is|are) red\b|\beyes?\b[^.,;]*\b(pink|bloodshot)\b/, ["eye redness"]],
  [/\bwater(y|ing) eyes?\b|\beyes? (is|are )?water(y|ing)\b|\bteary\b/, ["lacrimation"]],
  [/\bitch(y|ing) eyes?\b|\beyes? (is |are )?itch(y|ing)\b/, ["itchiness of eye"]],
  [/\b(sore|painful|aching) eyes?\b|\beyes? (hurt|hurts|ache|aches|pain)\b|\beye pain\b/, ["pain in eye"]],
  [/\b(blurr?y|fuzzy|cloudy) vision\b|\bcan'?t see (clearly|well|properly)\b|\bvision (is )?blurr?y\b/, ["diminished vision"]],
  [/\bseeing double\b/, ["double vision"]],
  [/\bsensitiv\w* to (light|bright)\b|\bhurts? (my eyes )?in (the )?light\b/, ["eye burns or stings"]],
  // nose, throat, chest, ears
  [/\brunny nose\b|\bnose (is )?running\b|\bsnot\b|\bsniffl\w+\b/, ["coryza"]],
  [/\b(stuffy|blocked|stuffed|clogged) (up )?nose\b|\bnose (is )?(stuffy|blocked)\b|\bcongest\w*\b/, ["nasal congestion"]],
  [/\bsneez\w+\b/, ["sneezing"]],
  [/\bscratchy throat\b|\bthroat (is )?(sore|scratchy|painful|hurts?)\b|\bpain(ful)? in (my )?throat\b/, ["sore throat"]],
  [/\b(trouble|difficulty|hard|painful) (to )?swallow\w*\b|\bhurts? to swallow\b|\b(can'?t|cannot|unable to) swallow\b/, ["difficulty in swallowing"]],
  [/\bhoarse\b|\blost (my )?voice\b/, ["hoarse voice"]],
  [/\b(phlegm|mucus|sputum|chesty)\b|\bcough\w* up (phlegm|mucus)\b/, ["coughing up sputum"]],
  [/\bcough\w* (up )?blood\b/, ["hemoptysis"]],
  [/\bear ?ache\b|\bear (hurts?|pain|is painful)\b|\bpain in (my )?ear\b/, ["ear pain"]],
  [/\bringing (in|of) (my |the )?ears?\b|\btinnitus\b/, ["ringing in ear"]],
  [/\b(blocked|plugged|clogged|stuffed) (up )?ears?\b/, ["plugged feeling in ear"]],
  [/\b(hard of hearing|can'?t hear|hearing loss|trouble hearing)\b/, ["diminished hearing"]],
  [/\bear (discharge|leaking)\b|\bpus (from|in) (my )?ear\b/, ["pus draining from ear"]],
  [/\bnose ?bleed\w*\b|\bbleeding (from )?(my |the )?nose\b/, ["nosebleed"]],
  // breathing, heart, chest
  [/\b(short|out) of breath\b|\bbreathless\b|\bcan'?t (catch my )?breath\b|\bcan'?t breathe\b|\bhard to breathe\b/, ["shortness of breath", "difficulty breathing"]],
  [/\bwheez\w+\b/, ["wheezing"]],
  [/\bchest (pain|hurts?|ache)\b|\bpain in (my |the )?chest\b/, ["sharp chest pain"]],
  [/\bchest (is )?(tight|heavy)\b|\btight(ness)? (in|of) (my |the )?chest\b|\bchest tightness\b/, ["chest tightness"]],
  [/\bchest (is )?burning\b|\bburning (in |of )?(my |the )?chest\b/, ["burning chest pain"]],
  [/\b(racing|pounding|fluttering|skipping) heart\b|\bheart (is )?(racing|pounding|fluttering|skipping)\b|\bheart palpitations?\b/, ["palpitations"]],
  [/\b(fast|rapid) heart ?(beat|rate)\b/, ["increased heart rate"]],
  [/\bacid reflux\b|\bacidity\b|\bheart ?burn\b/, ["heartburn"]],
  // digestion
  [/\bthrow(ing|n)? up\b|\bpuk(e|ing)\b|\bvomit\w*\b/, ["vomiting"]],
  [/\bfeel(ing)? (sick|queasy)\b|\bqueasy\b|\bnause\w+\b/, ["nausea"]],
  [/\bloose (stool|stools|motion|motions)\b|\bdiarrh?oea\b|\bdiarrhea\b|\brunny stool\b/, ["diarrhea"]],
  [/\b(tummy|stomach|belly|abdominal) ?(ache|pain|cramps?|hurts?)\b|\bpain in (my )?(tummy|stomach|belly|abdomen)\b/, ["sharp abdominal pain"]],
  [/\b(upper (stomach|abdominal)|top of (my )?(stomach|belly)) pain\b/, ["upper abdominal pain"]],
  [/\bbloat\w*\b|\bgassy\b|\bgas\b/, ["stomach bloating", "flatulence"]],
  [/\bconstipat\w+\b|\bhard (stool|stools|poop)\b|\bcan'?t (poop|pass stool)\b/, ["constipation"]],
  [/\bblood (in|on) (my |the )?(stool|stools|poop)\b|\bbloody (stool|stools)\b/, ["blood in stool"]],
  [/\b(black|tarry) (stool|stools|poop)\b/, ["melena"]],
  [/\b(no|poor|low|loss of|lost (my )?) ?appetite\b|\bnot hungry\b|\bdon'?t (feel like|want to) eat\w*\b|\boff my food\b/, ["decreased appetite"]],
  // general
  [/\bhigh temperature\b|\bfeverish\b|\bburning up\b|\bfever\b/, ["fever"]],
  [/\bshiver\w*\b|\bchills?\b/, ["chills"]],
  [/\b(tired|exhausted|worn out|drained|lethargic|fatigu\w+|no energy|low energy)\b/, ["fatigue"]],
  [/\bweak(ness)?\b|\bfeel weak\b/, ["weakness"]],
  [/\b(can'?t|cannot|trouble|difficulty|unable to) (fall )?sleep\w*\b|\binsomnia\b|\bsleepless\b|\bwake up (a lot|often) at night\b/, ["insomnia"]],
  [/\bdizz(y|iness)\b|\blight ?-?headed\b|\broom (is )?spinning\b|\bvertigo\b|\bspinning\b/, ["dizziness"]],
  [/\b(passed|blacked) out\b|\bfaint(ed|ing)?\b/, ["fainting"]],
  [/\b(body|muscle|whole body|all over) ?(aches?|pains?)\b|\baching all over\b|\bbody is aching\b/, ["ache all over"]],
  [/\bmuscle (pain|soreness|sore|aches?)\b|\bsore muscles?\b/, ["muscle pain"]],
  [/\bcramps?\b|\bmuscle (spasms?|cramps?)\b/, ["muscle cramps, contractures, or spasms"]],
  [/\bnight sweats?\b|\bsweat(ing|y)\b|\bsweating a lot\b/, ["sweating"]],
  [/\bfeel(ing)? cold\b|\balways cold\b/, ["feeling cold"]],
  [/\b(swollen|swelling) (glands?|lymph nodes?)\b|\bglands? (are )?swollen\b/, ["swollen lymph nodes"]],
  [/\b(swollen|puffy) (legs?|calves)\b|\bleg swelling\b/, ["leg swelling"]],
  [/\b(swollen|puffy) (feet|foot|toes?)\b/, ["foot or toe swelling"]],
  [/\b(swollen|puffy) ankles?\b/, ["ankle swelling"]],
  [/\b(yellow(ish)? (skin|eyes)|jaundice)\b/, ["jaundice"]],
  [/\bseizures?\b|\bconvuls\w+\b|\bhaving a fit\b/, ["seizures"]],
  [/\bnumb(ness)?\b|\btingling\b|\bpins and needles\b/, ["paresthesia", "loss of sensation"]],
  [/\b(memory loss|forgetful\w*|can'?t remember|losing my memory)\b/, ["disturbance of memory"]],
  [/\bslurr?(ed|ing) (my )?(words|speech)\b|\bslurred\b/, ["slurring words"]],
  [/\b(trouble|difficulty|hard) (to )?(speak|speaking|talk|talking)\b|\bcan'?t speak\b|\bcan'?t talk\b/, ["difficulty speaking"]],
  [/\blower back (pain|ache|hurts?)\b|\bpain in (my )?lower back\b|\blower back\b/, ["low back pain"]],
  [/\bmigraines?\b|\bhead ?aches?\b|\bhead (hurts?|pain|is (pounding|throbbing|aching|killing me))\b|\b(pounding|splitting|throbbing) head\b/, ["headache"]],
  [/\b(trouble|difficulty|problems?|struggl\w*) (with )?breathing\b|\bbreathing (problems?|trouble|difficult\w*)\b/, ["difficulty breathing", "shortness of breath"]],
  // skin, hair, mouth
  [/\bitch(y|ing|iness)\b/, ["itching of skin"]],
  [/\brash(es)?\b|\bhives\b|\bwelts?\b|\bbreaking out\b/, ["skin rash"]],
  [/\bdry (and )?(flaky |itchy )?skin\b|\bflaky skin\b|\bpeeling skin\b|\bskin (is )?(dry|flaky|peeling)\b/, ["skin dryness, peeling, scaliness, or roughness"]],
  [/\b(pimples?|acne|zits?|spots? on (my )?face|breakouts?)\b/, ["acne or pimples"]],
  [/\b(losing|lost) (my )?hair\b|\bhair (loss|fall|falling)\b|\bbald\w*\b|\bthinning hair\b/, ["too little hair"]],
  [/\bdandruff\b|\bflaky scalp\b/, ["dry or flaky scalp"]],
  [/\bitchy scalp\b|\bscalp (is )?itch\w*\b/, ["itchy scalp"]],
  [/\btooth ?ache\b|\btooth (pain|hurts?)\b|\bpain in (my )?tooth\b|\bteeth hurt\b/, ["toothache"]],
  [/\bbleeding gums?\b|\bgums? (are )?bleeding\b|\bgums? bleed\w*\b/, ["bleeding gums"]],
  [/\b(mouth|canker) (ulcers?|sores?)\b|\bulcers? in (my )?mouth\b|\bcanker sores?\b/, ["mouth ulcer"]],
  [/\bdry mouth\b|\bmouth (is )?dry\b/, ["mouth dryness"]],
  // urinary, reproductive
  [/\b(burning|stinging|painful|hurts?) (when|while|on) (i )?(pee|peeing|urinat\w+)\b|\bpainful urination\b|\bburning (urination|pee)\b|\bhurts to pee\b/, ["painful urination"]],
  [/\b(pee|peeing|urinat\w+) (a lot|often|too much|frequently)\b|\bfrequent (urination|peeing|urge to pee)\b|\b(need|have|got) to (go|pee|wee|urinate)\b[^.,;]*\b(all the time|often|a lot|constantly)\b|\bgo(ing)? to the (bathroom|toilet|loo) (all the time|often|a lot|constantly)\b/, ["frequent urination"]],
  [/\bblood (in|when) (my |the )?(pee|urine)\b|\bbloody (pee|urine)\b/, ["blood in urine"]],
  [/\b(leak\w*|can'?t hold) (my )?(pee|urine|bladder)\b|\bwetting myself\b/, ["involuntary urination"]],
  [/\b(period|menstrual|menstruation) (pain|cramps?)\b|\bpainful periods?\b/, ["painful menstruation"]],
  [/\bheavy (periods?|bleeding|flow)\b/, ["heavy menstrual flow"]],
  [/\b(missed|no|late|absent) period\b|\bperiods? (stopped|are late)\b/, ["absence of menstruation"]],
  [/\birregular (periods?|cycles?)\b/, ["unpredictable menstruation"]],
  [/\bhot (flush\w*|flash\w*)\b/, ["hot flashes"]],
  // mind
  [/\b(anxious|anxiety|nervous|worried all the time|panic\w*|on edge)\b/, ["anxiety and nervousness"]],
  [/\b(sad|depress\w*|hopeless|low mood|feeling down|worthless)\b/, ["depression"]],
  [/\b(angry|anger|rage|short temper\w*)\b/, ["excessive anger"]],
  [/\bnightmares?\b/, ["nightmares"]],
  [/\bhallucinat\w+|\bhearing voices\b|\bseeing things\b/, ["delusions or hallucinations"]],
];

/** Words that turn a symptom around: "no fever", "don't have a cough". */
const NEGATOR = /\b(no|not|without|never|nor|denies|denied|free of|don'?t|doesn'?t|didn'?t|haven'?t|hasn'?t|isn'?t|aren'?t)\b/g;
/** Where an itch is, when it is not the skin. A null target means the model has no such symptom. */
const ITCH_PLACES: [RegExp, string | null][] = [
  [/\beyelids?\b/, "itchy eyelid"],
  [/\beyes?\b/, "itchiness of eye"],
  [/\bears?\b/, "itchy ear(s)"],
  [/\bscalp\b/, "itchy scalp"],
  [/\b(throat|nose|nostrils?|mouth)\b/, null],
];
/** Phrases with "no" or "not" that do not deny a symptom. */
const NOT_A_DENIAL = /\b(not (sure|certain|only|really sure)|no idea|no doubt)\b/g;
/** Names too vague to match on their words alone. */
const SKIP_NAME = /^symptoms of |^problems with |\.\d$/;
/** Words ignored when comparing a symptom name with the text. */
const FILLER = new Set(["of", "in", "or", "and", "the", "a", "an", "to", "my", "on", "with", "from"]);
/** Word form used for matching: "swollen knee" meets "knee swelling", "knee hurts" meets "knee pain". */
const SAME_AS: Record<string, string> = { swollen: "swell", hurt: "pain" };
const key = (w: string) => SAME_AS[stem(w)] ?? stem(w);

interface Entry {
  name: string;
  tokens: string[];
}
const entryCache = new WeakMap<string[], Entry[]>();
function entriesFor(vocab: string[]): Entry[] {
  let e = entryCache.get(vocab);
  if (!e) {
    e = vocab
      .filter((n) => !SKIP_NAME.test(n))
      .map((name) => ({
        name,
        tokens: Array.from(new Set((name.match(/[a-z]+/g) ?? []).filter((w) => !FILLER.has(w)).map(key))),
      }))
      .filter((x) => x.tokens.length > 0);
    entryCache.set(vocab, e);
  }
  return e;
}

interface Hit {
  name: string;
  at: number;
}

function matchClause(clause: string, vocab: string[], vocabSet: Set<string>): Hit[] {
  const hits: Hit[] = [];
  let masked = clause;

  // 1. Everyday wording. Matched spans are blanked so that a phrase like "no appetite" is not read as a negation.
  for (const [re, names] of LEXICON) {
    for (const m of masked.matchAll(new RegExp(re.source, "g"))) {
      for (const name of names) if (vocabSet.has(name)) hits.push({ name, at: m.index ?? 0 });
      masked = masked.slice(0, m.index) + " ".repeat(m[0].length) + masked.slice((m.index ?? 0) + m[0].length);
    }
  }

  // 2. The symptom names themselves: every word of the name must appear close together.
  const words = Array.from(masked.matchAll(/[a-z]+/g))
    .filter((m) => !FILLER.has(m[0]))
    .map((m) => ({ s: key(m[0]), at: m.index ?? 0 }));
  for (const { name, tokens } of entriesFor(vocab)) {
    const spots = tokens.map((t) => words.map((w, i) => (w.s === t ? i : -1)).filter((i) => i >= 0));
    if (spots.some((s) => s.length === 0)) continue;
    let best: number | null = null;
    for (const start of spots[0]) {
      const idx = [start, ...spots.slice(1).map((s) => s.reduce((a, b) => (Math.abs(b - start) < Math.abs(a - start) ? b : a)))];
      if (Math.max(...idx) - Math.min(...idx) <= tokens.length) best = Math.min(...idx);
    }
    if (best !== null) hits.push({ name, at: words[best].at });
  }

  // 3. Drop a hit whose words are all inside a longer hit ("back pain" inside "low back pain").
  const tokensOf = new Map(entriesFor(vocab).map((e) => [e.name, new Set(e.tokens)]));
  const kept = hits.filter(
    (h) =>
      !hits.some((o) => {
        const a = tokensOf.get(h.name);
        const b = tokensOf.get(o.name);
        return a && b && o.name !== h.name && b.size > a.size && [...a].every((t) => b.has(t)) && Math.abs(o.at - h.at) < 40;
      }),
  );

  // "my eyes are red and itchy": the itch belongs to that body part, not the skin. Unknown places (throat, nose) get no match.
  const place = ITCH_PLACES.find(([re]) => re.test(clause));
  const fixed = kept.flatMap((h) => {
    if (h.name !== "itching of skin" || !place) return [h];
    return place[1] && vocabSet.has(place[1]) ? [{ ...h, name: place[1] }] : [];
  });

  // 4. Negation: a negator shortly before the symptom cancels it.
  const negators = Array.from(masked.replace(NOT_A_DENIAL, (m) => " ".repeat(m.length)).matchAll(NEGATOR)).map((m) => m.index ?? 0);
  return fixed.filter((h) => !negators.some((n) => n < h.at && h.at - n <= 40));
}

/** Fallback understanding of free text, no AI needed. Returns symptom names from `vocab`, in order of mention. */
export function matchSymptoms(text: string, vocab: string[]): string[] {
  const vocabSet = new Set(vocab);
  const clauses = text
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .slice(0, 600)
    .split(/[.,;!?\n]+|\bbut\b|\bhowever\b|\balthough\b/);
  const found = new Set<string>();
  for (const clause of clauses) for (const h of matchClause(clause, vocab, vocabSet).sort((a, b) => a.at - b.at)) found.add(h.name);
  return Array.from(found);
}

/** Pull a JSON list of symptom names out of the AI model's reply, keeping only names the model knows. */
export function parseLlmSymptoms(raw: string, vocab: string[], max = 12): string[] {
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const known = new Set(vocab);
  const clean = arr.filter((x): x is string => typeof x === "string").map((s) => s.trim().toLowerCase());
  return Array.from(new Set(clean.filter((s) => known.has(s)))).slice(0, max);
}
