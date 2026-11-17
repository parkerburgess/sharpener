import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { parseExamFilters } from "@/lib/exam-filters";
import { getUserId } from "@parkerburgess/wandering-parker-server";
import { badRequest, serverError } from "@/lib/api-response";

export async function GET(request: Request) {
  const filters = parseExamFilters(new URL(request.url).searchParams);
  if (!filters) return badRequest("days and topicId must be positive whole numbers");

  try {
    const userId = await getUserId();
    const exams = await dal.getExams(userId, filters);
    return NextResponse.json(exams);
  } catch (err) {
    console.error("[API] GET exams failed", err);
    return serverError("Failed to load exams");
  }
}
