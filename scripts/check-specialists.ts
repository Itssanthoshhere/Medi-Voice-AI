// Guards the disease -> AI doctor mapping against substring mistakes.  Run with:  npx tsx scripts/check-specialists.ts
import { specialistFor } from "../lib/symptom-model/specialist";

const expect: [string, string][] = [
  ["corneal abrasion", "Dr. Elliot"], // "corn" must not match "cornea" (skin)
  ["orbital cellulitis", "Dr. Elliot"], // eye, not skin
  ["sick sinus syndrome", "Dr. Sid"], // heart rhythm, not ENT
  ["herpangina", "Dr. Elliot"], // a viral throat infection, not "angina"
  ["conductive hearing loss", "Dr. Nico"], // "conduct" must not match the behaviour rule
  ["conduct disorder", "Dr. Layla"],
  ["developmental disability", "Dr. Elliot"],
  ["angina", "Dr. Sid"],
  ["corns", "Dr. Clara"],
  ["acute sinusitis", "Dr. Nico"],
  ["panic disorder", "Dr. Layla"],
  ["gynecomastia", "Dr. Elliot"],
  ["endometriosis", "Dr. Naina"],
  ["fracture of the arm", "Dr. Neil"],
];

let bad = 0;
for (const [disease, doctor] of expect) {
  const got = specialistFor(disease).doctorName;
  if (got !== doctor) {
    bad++;
    console.log(`${disease}: expected ${doctor}, got ${got}`);
  }
}
console.log(bad === 0 ? `OK: ${expect.length} mappings` : `FAIL: ${bad} wrong`);
process.exit(bad === 0 ? 0 : 1);
