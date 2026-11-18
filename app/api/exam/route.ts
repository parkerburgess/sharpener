import { NextResponse } from "next/server";
import { dal, NoQuestionsMatchedError } from "@/lib/dal";
import { getUserId } from "@parkerburgess/wandering-parker-server";
import { badRequest, serverError } from "@/lib/api-response";
import { parseCreateExamInput, readJsonBody } from "@/lib/request-parsing";
import type { CreateExamResponseDto } from "@/dto";

export async function POST(request: Request) {
  const input = parseCreateExamInput(await readJsonBody(request));
  if (!input) {
    return badRequest(
      "A title, a positive question count, and at least one level, topic and question type are required"
    );
  }

  try {
    const userId = await getUserId();
    const examId = await dal.createExam(userId, input);
    return NextResponse.json<CreateExamResponseDto>({ examId });
  } catch (err) {
    if (err instanceof NoQuestionsMatchedError) {
      return badRequest(err.message);
    }
    console.error("[API] POST exam failed", err);
    return serverError("Failed to create the exam");
  }
}
