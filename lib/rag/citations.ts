/**
 * The model is asked to finish with a line like "Sources used: [1][3]" (or "Sources used: none").
 * This removes that line from the reply and returns which reference numbers were named there or cited inline as [n].
 */
export function splitSources(reply: string, count: number): { text: string; cited: number[] } {
  const line = reply.match(/\n*[ \t]*[*_]*sources used[*_]*:?[*_]*[ \t]*([^\n]*)\s*$/i);
  const text = line ? reply.slice(0, line.index).trimEnd() : reply;
  const named = new Set<number>();
  for (const m of (line ? line[1] : "").matchAll(/\d+/g)) named.add(Number(m[0]));
  for (const m of text.matchAll(/\[(\d+)\]/g)) named.add(Number(m[1]));
  return { text, cited: Array.from(named).filter((n) => n >= 1 && n <= count).sort((a, b) => a - b) };
}
