import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { serverError } from "@/lib/api-response";

export async function GET() {
  try {
    const lookups = await dal.getLookups();
    return NextResponse.json(lookups);
  } catch (err) {
    console.error("[API] GET lookups failed", err);
    return serverError("Failed to load topics, levels and question types");
  }
}
