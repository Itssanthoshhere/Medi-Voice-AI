// Questions written after the retriever was tuned and never used to tune it. They include the kind of phrasing seen
// when the chat was tried on the deployed site. Run with:  npx tsx scripts/rag/fresh-questions.ts
import { retrieve } from "../../lib/rag/retrieve";

const FRESH: { q: string; want: string[] }[] = [
  { q: "what foods should I avoid if I have high cholesterol", want: ["Cholesterol", "How to Lower Cholesterol", "Cholesterol Levels: What You Need to Know"] },
  { q: "how much sleep do adults need", want: ["Healthy Sleep", "Sleep Disorders"] },
  { q: "my child has itchy red blisters all over, could it be chickenpox", want: ["Chickenpox"] },
  { q: "a round scaly red patch on my arm that is spreading", want: ["Tinea Infections"] },
  { q: "pain in my heel when I take my first steps in the morning", want: ["Heel Injuries and Disorders"] },
  { q: "my father keeps forgetting things and gets confused", want: ["Dementia", "Alzheimer's Disease"] },
  { q: "burning pain in my stomach that gets better when I eat", want: ["Peptic Ulcer"] },
  { q: "sudden severe headache with a stiff neck and fever", want: ["Meningitis"] },
  { q: "I want to quit smoking, where do I start", want: ["Quitting Smoking"] },
  { q: "my skin and eyes look yellow", want: ["Jaundice"] },
  { q: "painful blister on my lip", want: ["Cold Sores"] },
  { q: "I have a pain in the middle of my chest like burning after I eat", want: ["Heartburn", "GERD"] },
  { q: "lower back pain for two weeks", want: ["Back Pain"] },
  { q: "my toddler has a fever", want: ["Fever"] },
  { q: "feeling dizzy when I stand up quickly", want: ["Dizziness and Vertigo"] },
  { q: "ear hurts and my baby keeps pulling at it", want: ["Ear Infections"] },
];

// The first 12 are unseen. The last 4 are questions that failed on the deployed site, so they are a regression target.
const UNSEEN = 12;
const tally = { unseen: [0, 0, 0], known: [0, 0, 0] };
FRESH.forEach(({ q, want }, i) => {
  const titles = retrieve(q, 5, { perTopic: 1 }).map((s) => s.title);
  const rank = titles.findIndex((t) => want.includes(t));
  const t = i < UNSEEN ? tally.unseen : tally.known;
  t[0]++;
  if (rank === 0) t[1]++;
  if (rank >= 0 && rank < 3) t[2]++;
  if (process.argv.includes("-v") || rank < 0 || rank > 2)
    console.log(`${rank === 0 ? "✓" : rank > 0 && rank < 3 ? "~" : "✗"} ${i < UNSEEN ? "" : "[known] "}"${q}"\n     got ${titles.slice(0, 3).join(" | ") || "(nothing)"}`);
});
for (const [name, [n, h1, h3]] of Object.entries(tally)) console.log(`${name.padEnd(7)} ${n} questions: hit@1 ${h1}/${n}, hit@3 ${h3}/${n}`);
