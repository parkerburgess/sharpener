import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { parseExamFilters } from "@/lib/exam-filters";
import { getUserId } from "@parkerburgess/wandering-parker-server";
import { badRequest, serverError } from "@/lib/api-response";
import { toSkillRatingCardDto } from "@/lib/hydrate/skills";
import type { SkillRatingCardDto } from "@/dto";

export async function GET(request: Request) {
  const filters = parseExamFilters(new URL(request.url).searchParams);
  if (!filters) return badRequest("days and topicId must be positive whole numbers");

  try {
    const userId = await getUserId();
    const ratings = await dal.getSkillRatings(userId, filters);
    return NextResponse.json<SkillRatingCardDto[]>(ratings.map(toSkillRatingCardDto));
  } catch (err) {
    console.error("[API] GET skills failed", err);
    return serverError("Failed to load skill ratings");
  }
}
