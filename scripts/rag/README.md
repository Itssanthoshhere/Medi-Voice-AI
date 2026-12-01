# Grounded answers (retrieval-augmented generation)

The doctor chat can ground its answers in **MedlinePlus**, the public health library of the U.S. National Library of
Medicine, and show which pages it used. It is on by default and can be switched off with the book icon in the chat
header.

## How it works

1. **Offline:** `scripts/rag/build_corpus.py` turns the MedlinePlus health-topics XML (1,017 English topics) into
   3,443 short text chunks, saved as `lib/rag/corpus.json` (2.6 MB).
2. **Per question:** `/api/rag-chat` takes the patient's last two messages, finds the 3 best chunks
   (`lib/rag/retrieve.ts`), and adds them to the doctor's prompt as numbered reference material.
3. **Answer:** the request is passed to the existing `/api/ai-chat` handler unchanged, so the OpenRouter → Gemini
   fallbacks are reused. The reply is returned with its sources. The UI lists them under the message; sources the model
   actually cited as `[1]`, `[2]` are shown as "Sources", otherwise as "Related reading".
4. If nothing relevant is found, no references are added and the chat behaves exactly as before.

**Retrieval method:** BM25 keyword ranking (title matches count extra) with a small lay-term lexicon ("pee" →
urinary) and a coverage filter that drops weak matches. It runs in memory inside the serverless function and needs no
embedding service, database change or new key.

## Evaluation (`npx tsx scripts/rag/eval-retrieval.ts`)

49 plain-language patient questions, each with the MedlinePlus topic(s) that would be a correct source, plus 12
non-medical questions that should retrieve nothing. Settings were tuned on the even-numbered half (dev) and scored on
the odd-numbered half (test) that played no part in tuning.

| Held-out test half (24 in-scope, 6 off-topic) | hit@1 | hit@3 | MRR | Off-topic questions wrongly given sources |
|---|---|---|---|---|
| First version (no filter, no lexicon) | 50.0% | 62.5% | 0.586 | 100% |
| **Tuned (shipped)** | **58.3%** | **66.7%** | **0.666** | **17%** |

Across all 49 questions the tuned retriever scores hit@1 59.2%, hit@3 77.6%, MRR 0.703.

Read these with care:
- **Strict label matching understates quality.** Some "misses" are reasonable sources (e.g. "Vitamin D Deficiency" for a
  vitamin D question). Others are real failures (the burning-chest question also pulls in the "Burns" topic).
- **Small, self-written test set.** The questions were written by the developers, not drawn from real users. Treat the
  numbers as a sanity check, not a benchmark.
- **Keyword matching** cannot link everyday phrasing to the right topic when no words overlap. A semantic (embedding)
  retriever would do better and is the natural next step, but it needs an embedding model and key.
- **Not evaluated here:** whether the language model actually uses the references faithfully. That needs live model
  calls and a labelled answer set.

## Limits and safety

- MedlinePlus pages are general patient education, not clinical guidelines, and the corpus is a snapshot
  (generated 12/01/2026). Rebuild it with the script to refresh.
- Content is credited to MedlinePlus / NLM in the UI. Medical-emergency handling is unchanged: the chat page's
  existing red-flag checks run before any message is sent.
- Retrieval only adds context; the doctor prompt and its disclaimers are untouched.
- The counsellor persona (Dr. Maya) gets no references: its prompt forbids mentioning medication, and MedlinePlus pages on
  depression and anxiety discuss medicines. Its chat behaves exactly as before.

## Rebuild the corpus

```bash
# download mplus_topics_YYYY-MM-DD.xml from https://medlineplus.gov/xml.html, then:
python scripts/rag/build_corpus.py path/to/mplus_topics_YYYY-MM-DD.xml
npx tsx scripts/rag/eval-retrieval.ts
```
