import { NextRequest, NextResponse } from "next/server";
import { MAX_SYMPTOMS, SYMPTOM_VOCABULARY, predictDiseases } from "@/lib/symptom-model/predict";
import { specialistFor } from "@/lib/symptom-model/specialist";
import { checkEmergencySymptoms } from "@/app/(routes)/dashboard/medical-agent/_utils/emergencyDetector";

const VALID = new Set(SYMPTOM_VOCABULARY);

// The symptom list the model understands, so the UI does not need to bundle the model.
export async function GET() {
  return NextResponse.json({ symptoms: SYMPTOM_VOCABULARY, maxSymptoms: MAX_SYMPTOMS });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const symptoms: unknown = body?.symptoms;

    if (!Array.isArray(symptoms) || !symptoms.every((s) => typeof s === "string")) {
      return NextResponse.json({ error: "symptoms must be an array of strings" }, { status: 400 });
    }
    const selected = Array.from(new Set(symptoms as string[])).filter((s) => VALID.has(s));
    if (selected.length < 2) {
      return NextResponse.json({ error: "Please select at least 2 symptoms." }, { status: 400 });
    }
    if (selected.length > MAX_SYMPTOMS) {
      return NextResponse.json({ error: `Please select at most ${MAX_SYMPTOMS} symptoms.` }, { status: 400 });
    }

    const predictions = predictDiseases(selected, 5).map((p) => {
      const doctor = specialistFor(p.disease);
      return { ...p, specialist: doctor.specialist, doctorName: doctor.doctorName, doctorId: doctor.id };
    });

    // Reuse the platform's existing red-flag detector on the selected symptom names.
    const emergency = checkEmergencySymptoms(selected.join(", "));

    return NextResponse.json({
      predictions,
      emergency: emergency.isEmergency ? emergency : null,
      model: { type: "logistic regression", trainedOn: "public augmented disease-symptom dataset" },
    });
  } catch (error) {
    console.error("symptom-predict error:", error);
    return NextResponse.json({ error: "Prediction failed" }, { status: 500 });
  }
}
