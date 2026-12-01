import { NextRequest, NextResponse } from "next/server";
import { openai } from "@/config/OpenAiModel";
import { MAX_SYMPTOMS, SYMPTOM_VOCABULARY } from "@/lib/symptom-model/predict";
import { matchSymptoms, parseLlmSymptoms } from "@/lib/symptom-model/extract";
import { checkEmergencySymptoms } from "@/app/(routes)/dashboard/medical-agent/_utils/emergencyDetector";

const INSTRUCTIONS = `You map a patient's own words to symptom names from a fixed list.
Rules:
- Use ONLY names copied exactly from the list. Choose the closest name for everyday wording
  (for example "red eyes" -> "eye redness", "runny nose" -> "coryza", "throwing up" -> "vomiting", "tired" -> "fatigue").
- Include a symptom only if the patient says they HAVE it. Ignore anything they deny ("no fever", "don't have a cough").
- Return ONLY a JSON array of strings, at most ${MAX_SYMPTOMS}. Return [] if nothing matches.

Symptom list:
${SYMPTOM_VOCABULARY.join("; ")}`;

/**
 * POST /api/symptom-extract   Body: { text }
 * Understands free text and returns the symptom names the model knows (`symptoms`), how it was understood
 * (`method`: "ai" or "keywords"), and whether the words themselves look like an emergency.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const text = typeof body?.text === "string" ? body.text.trim().slice(0, 500) : "";
    if (!text) return NextResponse.json({ error: "Please describe your symptoms." }, { status: 400 });

    let symptoms: string[] = [];
    let method: "ai" | "keywords" = "keywords";
    try {
      // Bounded on purpose: if the AI service hangs, give up quickly so the keyword matcher below still answers.
      const completion = await openai.chat.completions.create(
        {
          model: "openai/gpt-4o-mini",
          temperature: 0,
          max_tokens: 200,
          messages: [
            { role: "system", content: INSTRUCTIONS },
            { role: "user", content: text },
          ],
        },
        { timeout: 8000, maxRetries: 0 },
      );
      symptoms = parseLlmSymptoms(completion.choices[0]?.message?.content ?? "", SYMPTOM_VOCABULARY, MAX_SYMPTOMS);
      if (symptoms.length) method = "ai";
    } catch (err) {
      console.warn("symptom-extract: AI unavailable, using keyword matching:", err instanceof Error ? err.message : err);
    }
    if (!symptoms.length) symptoms = matchSymptoms(text, SYMPTOM_VOCABULARY).slice(0, MAX_SYMPTOMS);

    // The red-flag check runs on the person's own words too, so "crushing chest pain" is flagged even if mapping misses.
    const emergency = checkEmergencySymptoms(text);
    return NextResponse.json({ symptoms, method, emergency: emergency.isEmergency ? emergency : null });
  } catch (error) {
    console.error("symptom-extract error:", error);
    return NextResponse.json({ error: "Could not understand that. Please try again." }, { status: 500 });
  }
}
