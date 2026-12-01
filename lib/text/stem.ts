/**
 * Crude suffix stripping so word forms meet ("depressed" / "depression", "eyes" / "eye").
 * Applied to both sides of every comparison (documents and queries), so it only needs to be consistent.
 * Shared by the health-page search (lib/rag/retrieve.ts) and the symptom matcher (lib/symptom-model/extract.ts).
 */
export function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("sses")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 6 && w.endsWith("ion")) return w.slice(0, -3);
  return w;
}
