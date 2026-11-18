import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { serverError } from "@/lib/api-response";
import { toTopicQuestionCountsDto } from "@/lib/hydrate/lookups";
import type { TopicQuestionCountsDto } from "@/dto";

export async function GET() {
  try {
    const counts = await dal.getQuestionCountsByTopic();
    return NextResponse.json<TopicQuestionCountsDto[]>(counts.map(toTopicQuestionCountsDto));
  } catch (err) {
    console.error("[API] GET question counts failed", err);
    return serverError("Failed to load question counts");
  }
}
