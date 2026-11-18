import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { serverError } from "@/lib/api-response";
import { toLookupsDto } from "@/lib/hydrate/lookups";
import type { LookupsDto } from "@/dto";

export async function GET() {
  try {
    const lookups = await dal.getLookups();
    return NextResponse.json<LookupsDto>(toLookupsDto(lookups));
  } catch (err) {
    console.error("[API] GET lookups failed", err);
    return serverError("Failed to load topics, levels and question types");
  }
}
