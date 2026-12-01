import { NextRequest, NextResponse } from "next/server";
import { retrieve } from "@/lib/rag/retrieve";
import { splitSources } from "@/lib/rag/citations";
import { POST as aiChat } from "../ai-chat/route";

type ChatMessage = { role: string; content: string };

/**
 * Grounded doctor chat: finds relevant MedlinePlus passages for the patient's question, hands them to the
 * existing /api/ai-chat handler as reference material (so its OpenRouter -> Gemini fallbacks are reused unchanged),
 * and returns the answer together with the sources.
 */
export async function POST(req: NextRequest) {
  try {
    const { messages, doctorPrompt, notes } = await req.json();

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "Messages are required and must be an array" }, { status: 400 });
    }

    // Search with the last two things the patient said, so a short follow-up ("and for how long?") keeps its context.
    const query = (messages as ChatMessage[])
      .filter((m) => m?.role === "user" && typeof m.content === "string")
      .slice(-2)
      .map((m) => m.content)
      .join(" ")
      .slice(0, 600);

    // Two passages can come from the same health topic. Number by topic so each source is listed and cited once.
    const topics = new Map<string, { title: string; url: string; text: string }>();
    // The counsellor persona is told never to mention medication, but MedlinePlus pages on depression and anxiety do.
    // Same persona test as /api/ai-chat; for these doctors the chat stays exactly as it was, without references.
    const isCounsellor = /mental health|maya|counsell?or/i.test(doctorPrompt ?? "");
    for (const s of isCounsellor ? [] : retrieve(query, 3)) {
      const t = topics.get(s.url);
      if (t) t.text += `\n${s.text}`;
      else topics.set(s.url, { title: s.title, url: s.url, text: s.text });
    }
    const found = Array.from(topics.values());

    const referenceBlock = found.length
      ? `\n\nReference material from MedlinePlus (U.S. National Library of Medicine). Use it where it is relevant to the patient's latest question. Never invent a citation. If the references do not cover the question, answer from general medical knowledge. Finish your reply with one last line that names the references you relied on, exactly like "Sources used: [1][3]", or "Sources used: none" if you did not use any.\n` +
        found.map((s, i) => `[${i + 1}] ${s.title}: ${s.text}`).join("\n\n")
      : "";

    const upstream = await aiChat(
      new NextRequest(new URL("/api/ai-chat", req.url), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages, doctorPrompt, notes: `${notes || "None provided"}${referenceBlock}` }),
      }),
    );
    const data = await upstream.json();
    if (!upstream.ok) return NextResponse.json(data, { status: upstream.status });

    const { text, cited } = splitSources(data.result ?? "", found.length);
    const sources = found.map((s, i) => ({ n: i + 1, title: s.title, url: s.url, cited: cited.includes(i + 1) }));

    return NextResponse.json({ result: text, sources, source: "MedlinePlus, U.S. National Library of Medicine" });
  } catch (error) {
    console.error("Error in rag-chat route:", error);
    return NextResponse.json({ error: "Failed to generate AI response" }, { status: 500 });
  }
}
