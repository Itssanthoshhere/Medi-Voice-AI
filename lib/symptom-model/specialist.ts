import { AIDoctorAgents, DoctorAgent } from "@/shared/list";

// Disease names come from the dataset; this keyword table maps them to the app's 11 AI doctors.
// Order matters: the first matching rule wins. Anything unmatched goes to the General Physician (id 1).
// Each pattern must start at a word boundary (applied below), so "corn" cannot match inside "cornea".
const RULES: { id: number; words: RegExp }[] = [
  // Eye conditions: there is no eye specialist in the roster, so they must not fall through to skin or ENT rules.
  { id: 1, words: /eye|cornea|corneal|retin|ocular|conjunctiv|orbital|glaucoma|cataract|macular|uveitis|stye|blephar|optic/i },
  { id: 11, words: /suicid|self[- ]harm|abuse|trauma|ptsd|post[- ]?traumatic/i },
  { id: 4, words: /anxiety|depress|panic|bipolar|schizo|psychosis|phobia|adhd|attention deficit|obsessive|eating disorder|personality|conduct disorder|somatoform|dissociative|insomnia|mental/i },
  { id: 9, words: /pregnan|menstru|menopaus|ovar|uter|vagin|vulv|cervi|endometri|pcos|breast|labor|lactation|fetal|miscarr|amenorrh|prolapse|mastitis|gynecolog|pelvic|premenstr/i },
  { id: 10, words: /tooth|teeth|dental|gingiv|oral|mouth|jaw|tmj|temporomandibular|periodont/i },
  { id: 6, words: /heart|cardi|hypertens|angina|sick sinus|arrhythm|atrial|ventric|coronary|aort|valve|myocard|pericard|endocard|hypotens|atheroscler|fibrillation|tachycard/i },
  { id: 7, words: /\bear\b|otitis|sinus|tonsil|laryn|pharyn|rhinit|nose|nasal|throat|hearing|vertigo|tinnitus|epistaxis|deviated|eustachian|mastoid|meniere/i },
  { id: 3, words: /skin|derma|eczema|acne|psoria|rash|cellulit|wart|fungal|rosacea|urticaria|hives|scabies|lice|melanoma|abscess|impetigo|ringworm|lichen|vitiligo|pemphig|alopecia|callus|corns?\b|sunburn|keratos|hair|nail|ulcer of the skin|burn/i },
  { id: 8, words: /fractur|arthrit|spondyl|sprain|strain|joint|bone|osteo|tendon|tendin|scolio|carpal|bursitis|gout|dislocat|sciatica|disc|rotator|meniscus|ligament|spinal|muscle|back pain|plantar|clubfoot|limb|knee|hip|shoulder|ankle|wrist|elbow/i },
  { id: 5, words: /diet|nutrition|vitamin|obes|malnutrition|deficien|metabolic|diabet|thyroid|cholesterol|lipid|hyperlipid|hypoglyc|hyperglyc|anemia|anaemia/i },
  { id: 2, words: /infant|child|pediatric|neonat|newborn|teething|croup|colic|congenital|birth/i },
];

const COMPILED = RULES.map((r) => ({ id: r.id, words: new RegExp(`\\b(?:${r.words.source})`, "i") }));

export function specialistFor(disease: string): DoctorAgent {
  const id = COMPILED.find((r) => r.words.test(disease))?.id ?? 1;
  return AIDoctorAgents.find((d) => Number(d.id) === id) ?? AIDoctorAgents[0];
}
