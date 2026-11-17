import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { serverError } from "@/lib/api-response";

export async function GET() {
  try {
    const counts = await dal.getQuestionCountsByTopic();
    return NextResponse.json(counts);
  } catch (err) {
    console.error("[API] GET question counts failed", err);
    return serverError("Failed to load question counts");
  }
}
