import { NextResponse } from "next/server";
import { dal } from "@/lib/dal";
import { getUserId } from "@parkerburgess/wandering-parker-server";
import { badRequest, notFound, serverError } from "@/lib/api-response";
import { parsePositiveInt } from "@/lib/request-parsing";
import { toExamResultCardDto } from "@/lib/hydrate/exams";
import type { ExamResultCardDto } from "@/dto";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ examId: string }> }
) {
  const examId = parsePositiveInt((await params).examId);
  if (examId === null) return badRequest("Invalid exam id");

  try {
    const userId = await getUserId();
    const exam = await dal.getExam(userId, examId);
    if (!exam) return notFound("Exam not found");
    return NextResponse.json<ExamResultCardDto>(toExamResultCardDto(exam));
  } catch (err) {
    console.error("[API] GET exam failed", err);
    return serverError("Failed to load the exam");
  }
}
