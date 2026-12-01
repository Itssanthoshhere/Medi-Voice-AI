/**
 * The model is asked to give a line like "Sources used: [1][3]" (or "Sources used: none").
 * This removes every line that starts that way, wherever it sits (the doctor's disclaimer may follow it), and returns
 * which reference numbers were named there or cited inline as [n]. Ordinary sentences that merely contain the words
 * "sources used" are left alone: the line must start with them and have a colon. The model sometimes puts the
 * marker at the end of a sentence instead of on its own line, so "Sources used: [1][2]" or "Sources used: none" is
 * also removed mid-line (it must be followed by bracketed numbers or "none").
 */
export function splitSources(reply: string, count: number): { text: string; cited: number[] } {
  const named = new Set<number>();
  const text = reply
    .replace(/^[ \t]*[*_#>-]*[ \t]*sources(?: used)?[*_]*:[*_]*(.*)$/gim, (_line, rest: string) => {
      for (const m of rest.matchAll(/\d+/g)) named.add(Number(m[0]));
      return "";
    })
    .replace(/[ \t]*[*_]*sources used[*_]*:[*_]*[ \t]*(?:none|(?:\[\d+\][ ,]*)+)/gi, (marker: string) => {
      for (const m of marker.matchAll(/\d+/g)) named.add(Number(m[0]));
      return "";
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  for (const m of text.matchAll(/\[(\d+)\]/g)) named.add(Number(m[1]));
  return { text, cited: Array.from(named).filter((n) => n >= 1 && n <= count).sort((a, b) => a - b) };
}
