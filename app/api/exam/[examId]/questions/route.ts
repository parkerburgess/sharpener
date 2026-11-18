import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { getUserId } from "@parkerburgess/wandering-parker-server";
import { badRequest, notFound, serverError } from "@/lib/api-response";
import { parsePositiveInt } from "@/lib/request-parsing";
import { toExamQuestionDto } from "@/lib/hydrate/questions";
import type { ExamQuestionDto } from "@/dto";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ examId: string }> }
) {
  const examId = parsePositiveInt((await params).examId);
  if (examId === null) return badRequest("Invalid exam id");

  try {
    const userId = await getUserId();
    const questions = await dal.getExamQuestions(userId, examId);
    // Every exam has at least one question, so none means it isn't this user's.
    if (questions.length === 0) return notFound("Exam not found");
    return NextResponse.json<ExamQuestionDto[]>(questions.map(toExamQuestionDto));
  } catch (err) {
    console.error("[API] GET exam questions failed", err);
    return serverError("Failed to load questions");
  }
}
